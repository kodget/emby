from django.db import models
from django.contrib.auth.models import User
from cloudinary.models import CloudinaryField
from datetime import date
from django.utils import timezone
import uuid


class MediaAsset(models.Model):
    """Authoritative storage identity; expiring delivery URLs are never persisted."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.PROTECT, related_name='+')
    uploaded_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='+')
    public_id = models.CharField(max_length=512)
    resource_type = models.CharField(max_length=10)
    delivery_type = models.CharField(max_length=20, default='authenticated')
    format = models.CharField(max_length=20, blank=True)
    file_size = models.BigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['public_id', 'resource_type', 'delivery_type'],
                                               name='unique_private_media_identity')]


# -------------------------
# CURRICULUM STRUCTURE
# -------------------------
class Subject(models.Model):
    """Anatomy, Physiology, Biochemistry"""
    # Null is legacy/unassigned, never shared access. Ownership is assigned by a reviewed migration.
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.PROTECT,
                                    null=True, blank=True, editable=False, related_name='+')
    id = models.CharField(max_length=50, primary_key=True)  # e.g., 'anatomy'
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['order']

    def __str__(self):
        return self.name


class Block(models.Model):
    """Block within a subject (e.g., Block 1, Block 2)"""
    id = models.CharField(max_length=50, primary_key=True)  # e.g., 'anatomy-block-1'
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='blocks')
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['order']

    def __str__(self):
        return f"{self.subject.name} - {self.name}"


class SubBlock(models.Model):
    """Sub-block within a block (e.g., Gross Anatomy, Histology, Embryology)"""
    id = models.CharField(max_length=50, primary_key=True)  # e.g., 'gross-anatomy'
    block = models.ForeignKey(Block, on_delete=models.CASCADE, related_name='sub_blocks')
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['order']

    def __str__(self):
        return f"{self.block.name} - {self.name}"


class Topic(models.Model):
    """Topic within a sub-block or directly under a block"""
    id = models.CharField(max_length=50, primary_key=True)  # e.g., 'upper-limb'
    sub_block = models.ForeignKey(SubBlock, on_delete=models.CASCADE, related_name='topics', null=True, blank=True)
    block = models.ForeignKey(Block, on_delete=models.CASCADE, related_name='topics', null=True, blank=True)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['order']

    def __str__(self):
        parent = self.sub_block or self.block
        return f"{parent.name if parent else 'No Parent'} - {self.name}"


# -------------------------
# SLIDES & MATERIALS
# -------------------------
class DocumentKind(models.TextChoices):
    SLIDES = 'slides', 'Slides'
    PAST = 'past_question', 'Past questions'


class Slide(models.Model):
    """Individual slide/material for reading"""
    document_kind = models.CharField(max_length=16, choices=DocumentKind.choices, default=DocumentKind.SLIDES)
    source_digest = models.CharField(max_length=64, null=True, editable=False, db_index=True)
    # Null is legacy/unassigned, never shared access. Ownership is assigned by a reviewed migration.
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.PROTECT,
                                    null=True, blank=True, editable=False, related_name='+')
    id = models.CharField(max_length=50, primary_key=True)
    title = models.CharField(max_length=200)
    
    # Link to curriculum hierarchy
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='slides', null=True, blank=True)
    block = models.ForeignKey(Block, on_delete=models.CASCADE, related_name='slides', null=True, blank=True)
    sub_block = models.ForeignKey(SubBlock, on_delete=models.CASCADE, related_name='slides', null=True, blank=True)
    topic = models.ForeignKey('Topic', on_delete=models.CASCADE, related_name='slides', null=True, blank=True)
    
    # File information - stored in Cloudinary
    file = CloudinaryField('file', null=True, blank=True, resource_type='auto')
    asset = models.ForeignKey(MediaAsset, on_delete=models.PROTECT, null=True, blank=True, related_name='slides')
    file_url = models.URLField(blank=True)  # Legacy or external URLs
    file_type = models.CharField(max_length=20, default='pdf')  # pdf, pptx, docx
    page_count = models.IntegerField(default=0)
    
    # Status tracking for background processing
    generation_status = models.CharField(
        max_length=20, 
        choices=[('pending', 'Pending'), ('in_progress', 'In Progress'), ('completed', 'Completed'), ('failed', 'Failed')], 
        default='pending'
    )
    
    # Metadata
    uploaded_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='uploaded_slides')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.title

    @property
    def get_file_url(self):
        from .private_media import content_file_url
        return content_file_url(self)
    
    @property
    def subject_name(self):
        """Return subject name if subject exists"""
        return self.subject.name if self.subject else None
    
    @property
    def block_name(self):
        """Return block name if block exists"""
        return self.block.name if self.block else None
    
    @property
    def sub_block_name(self):
        """Return sub-block name if sub-block exists"""
        return self.sub_block.name if self.sub_block else None
    
    @property
    def topic_name(self):
        """Return topic name if topic exists"""
        return self.topic.name if self.topic else None


class SlideContent(models.Model):
    """Extracted content from slides (text and images per page)"""
    slide = models.OneToOneField(Slide, on_delete=models.CASCADE, related_name='content', primary_key=True)
    
    # Extraction status
    is_extracted = models.BooleanField(default=False)
    extraction_error = models.TextField(blank=True)
    
    # Content stored as JSON
    # Format: {"total_pages": 10, "pages": [{"page_number": 1, "content": "text", "images": []}]}
    content_data = models.JSONField(default=dict, blank=True)
    
    # Metadata
    extracted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    def __str__(self):
        return f"Content for {self.slide.title}"


class SlideSearchPage(models.Model):
    """Plain saved page text for search; no embeddings, files or provider calls."""
    slide = models.ForeignKey(Slide, on_delete=models.CASCADE, related_name='search_pages')
    page_number = models.PositiveIntegerField()
    text = models.TextField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=['slide', 'page_number'], name='unique_slide_search_page')]


class Material(models.Model):
    """Additional materials (videos, images, past questions, PDFs, etc.)"""
    MATERIAL_TYPES = [
        ('video', 'Video'),
        ('image', 'Image'),
        ('pdf', 'PDF Document'),
        ('pptx', 'PowerPoint'),
        ('docx', 'Word Document'),
        ('past_question', 'Past Question'),
        ('other', 'Other'),
    ]
    
    # Null is legacy/unassigned, never shared access. Ownership is assigned by a reviewed migration.
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.PROTECT,
                                    null=True, blank=True, editable=False, related_name='+')
    id = models.CharField(max_length=50, primary_key=True)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    material_type = models.CharField(max_length=20, choices=MATERIAL_TYPES)
    
    # Link to curriculum hierarchy
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='materials')
    block = models.ForeignKey(Block, on_delete=models.CASCADE, related_name='materials')
    sub_block = models.ForeignKey(SubBlock, on_delete=models.CASCADE, related_name='materials', null=True, blank=True)
    topic = models.ForeignKey('Topic', on_delete=models.CASCADE, related_name='materials', null=True, blank=True)
    
    # File information - stored in Cloudinary
    file = CloudinaryField('file', null=True, blank=True, resource_type='auto')
    asset = models.ForeignKey(MediaAsset, on_delete=models.PROTECT, null=True, blank=True, related_name='materials')
    file_url = models.URLField(blank=True)  # For external URLs (e.g., YouTube)
    file_size = models.BigIntegerField(default=0)  # in bytes
    
    # Metadata
    uploaded_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='uploaded_materials')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.title} ({self.material_type})"

    @property
    def get_file_url(self):
        from .private_media import content_file_url
        return content_file_url(self)


# -------------------------
# USER PROGRESS
# -------------------------
class UserProgress(models.Model):
    """Track user progress on slides"""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='progress')
    slide = models.ForeignKey(Slide, on_delete=models.CASCADE, related_name='user_progress')
    
    # Progress tracking
    current_page = models.IntegerField(default=1)
    total_pages = models.IntegerField(default=0)
    completed = models.BooleanField(default=False)
    last_accessed = models.DateTimeField(auto_now=True)
    
    # Time tracking
    time_spent_minutes = models.IntegerField(default=0)
    # Carry sub-minute intervals without changing historical whole minutes.
    reading_seconds_remainder = models.PositiveSmallIntegerField(default=0)
    
    class Meta:
        unique_together = ['user', 'slide']
        ordering = ['-last_accessed']

    def __str__(self):
        return f"{self.user.username} - {self.slide.title}"

    @property
    def progress_percentage(self):
        if self.total_pages == 0:
            return 0
        return int((self.current_page / self.total_pages) * 100)


class CourseReadingCheckpoint(models.Model):
    """Receipt for both timed and position-only course reading saves."""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    slide = models.ForeignKey(Slide, on_delete=models.CASCADE)
    request_id = models.UUIDField()
    current_page = models.PositiveIntegerField()
    seconds = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'request_id'], name='unique_course_reading_request')]


class StudyProfile(models.Model):
    """User's personal study goals and configurations for the planner"""
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='study_profile')
    exam_date = models.DateField(null=True, blank=True)
    daily_study_minutes = models.IntegerField(default=120)
    
    # Store subject IDs or course codes they are focusing on
    target_subjects = models.ManyToManyField('Subject', blank=True, related_name='targeted_by_profiles')
    
    # JSON array of specific topic strings or IDs to focus on
    focus_areas = models.JSONField(default=list, blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.user.username}'s Study Profile"


# -------------------------
# SCHEDULE & ACTIVITIES
# -------------------------
class ScheduleItem(models.Model):
    """User's scheduled study activities"""
    ACTIVITY_TYPES = [
        ('read', 'Read'),
        ('quiz', 'Quiz'),
        ('theory', 'Theory Questions'),
        ('flashcards', 'Flashcards'),
        ('steeplechase', 'Steeplechase'),
        ('histology', 'Histology'),
    ]
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='schedule_items')
    activity_type = models.CharField(max_length=20, choices=ACTIVITY_TYPES)
    title = models.CharField(max_length=200)
    
    # Link to content
    slide = models.ForeignKey(Slide, on_delete=models.CASCADE, null=True, blank=True)
    sub_block = models.ForeignKey(SubBlock, on_delete=models.CASCADE, null=True, blank=True)
    block = models.ForeignKey(Block, on_delete=models.CASCADE, null=True, blank=True)
    
    # Scheduling
    scheduled_date = models.DateField()
    scheduled_time = models.TimeField(null=True, blank=True)
    estimated_minutes = models.IntegerField(default=30)
    
    # Completion
    completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['scheduled_date', 'scheduled_time']

    def __str__(self):
        return f"{self.user.username} - {self.title} ({self.scheduled_date})"


# -------------------------
# GAMIFICATION
# -------------------------
class UserStats(models.Model):
    """User statistics and gamification data"""
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='stats')
    
    # Points and ranking
    points = models.IntegerField(default=0)
    rank = models.IntegerField(default=0)
    
    # Streak tracking
    current_streak = models.IntegerField(default=0)
    longest_streak = models.IntegerField(default=0)
    last_activity_date = models.DateField(null=True, blank=True)
    
    # School and class info
    school = models.CharField(max_length=200, blank=True)
    set_name = models.CharField(max_length=100, blank=True)
    
    # Privacy settings
    public_profile = models.BooleanField(default=True)
    public_rank = models.BooleanField(default=True)
    
    # Usage tracking
    total_study_minutes = models.IntegerField(default=0)
    slides_completed = models.IntegerField(default=0)
    quizzes_taken = models.IntegerField(default=0)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def active_streak(self):
        from django.utils import timezone
        import datetime
        if not self.last_activity_date:
            return 0
            
        today = timezone.localdate()
        if not today - datetime.timedelta(days=1) <= self.last_activity_date <= today:
            return 0
        return self.current_streak

    def __str__(self):
        return f"{self.user.username} - {self.points} points"


# -------------------------
# COMMUNITY
# -------------------------
class CommunityPost(models.Model):
    """Community feed posts"""
    POST_TYPES = [
        ('achievement', 'Achievement'),
        ('question', 'Question'),
        ('discussion', 'Discussion'),
        ('resource', 'Resource'),
    ]
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='posts')
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.CASCADE, null=True, blank=True, related_name='community_posts')
    # A missing class never grants visibility. Global sharing is always explicit.
    is_global = models.BooleanField(default=False, db_index=True, editable=False)
    post_type = models.CharField(max_length=20, choices=POST_TYPES)
    content = models.TextField()
    
    # Optional links
    slide = models.ForeignKey(Slide, on_delete=models.SET_NULL, null=True, blank=True)
    sub_block = models.ForeignKey(SubBlock, on_delete=models.SET_NULL, null=True, blank=True)
    topic = models.ForeignKey('Topic', on_delete=models.SET_NULL, null=True, blank=True)
    
    # Engagement
    likes_count = models.IntegerField(default=0)
    comments_count = models.IntegerField(default=0)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(is_global=False) | models.Q(
                    class_group__isnull=True, slide__isnull=True, sub_block__isnull=True, topic__isnull=True,
                ),
                name='global_posts_exclude_class_content',
            )
        ]
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.user.username} - {self.post_type} ({self.created_at.date()})"


class PostLike(models.Model):
    """Track post likes"""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    post = models.ForeignKey(CommunityPost, on_delete=models.CASCADE, related_name='likes')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ['user', 'post']


class PostComment(models.Model):
    """Comments on posts"""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    post = models.ForeignKey(CommunityPost, on_delete=models.CASCADE, related_name='comments')
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f"{self.user.username} on {self.post.id}"


# -------------------------
# TESTS & ASSESSMENTS
# -------------------------
class UpcomingTest(models.Model):
    """Scheduled tests and exams"""
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    
    # Link to curriculum
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='tests')
    sub_blocks = models.ManyToManyField(SubBlock, blank=True)
    
    # Scheduling
    test_date = models.DateField()
    test_time = models.TimeField(null=True, blank=True)
    duration_minutes = models.IntegerField(default=60)
    
    # Metadata
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['test_date']

    def __str__(self):
        return f"{self.title} - {self.test_date}"


# -------------------------
# STUDY TIME TRACKING
# -------------------------
class DailyStudySession(models.Model):
    """Track daily study time for weekly charts"""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='daily_sessions')
    date = models.DateField(default=date.today)
    minutes_studied = models.IntegerField(default=0)
    sessions_count = models.IntegerField(default=0)
    
    class Meta:
        unique_together = ['user', 'date']
        ordering = ['-date']
    
    def __str__(self):
        return f"{self.user.username} - {self.date} - {self.minutes_studied}min"


# -------------------------
# STEEPLECHASE SYSTEM
# -------------------------
class AnatomicalRegion(models.TextChoices):
    """The eight regions an OSPE station can belong to."""
    UPPER_LIMB = "UPPER_LIMB", "Upper Limb"
    LOWER_LIMB = "LOWER_LIMB", "Lower Limb"
    THORAX = "THORAX", "Thorax"
    ABDOMEN = "ABDOMEN", "Abdomen"
    PELVIS = "PELVIS", "Pelvis"
    PERINEUM = "PERINEUM", "Perineum"
    HEAD_NECK = "HEAD_NECK", "Head and Neck"
    NEUROANATOMY = "NEUROANATOMY", "Neuroanatomy"
    UNKNOWN = "UNKNOWN", "Unclassified"


class HistologyTopic(models.TextChoices):
    """Tissue classes for histology spots."""
    EPITHELIUM = "EPITHELIUM", "Epithelium"
    CONNECTIVE_TISSUE = "CONNECTIVE_TISSUE", "Connective tissue"
    MUSCLE = "MUSCLE", "Muscle"
    NERVOUS_TISSUE = "NERVOUS_TISSUE", "Nervous tissue"
    BLOOD = "BLOOD", "Blood"
    CARTILAGE_BONE = "CARTILAGE_BONE", "Cartilage and bone"
    LYMPHOID = "LYMPHOID", "Lymphoid"
    CARDIOVASCULAR = "CARDIOVASCULAR", "Cardiovascular"
    RESPIRATORY = "RESPIRATORY", "Respiratory"
    GASTROINTESTINAL = "GASTROINTESTINAL", "Gastrointestinal"
    LIVER_PANCREAS = "LIVER_PANCREAS", "Liver and pancreas"
    URINARY = "URINARY", "Urinary"
    MALE_REPRODUCTIVE = "MALE_REPRODUCTIVE", "Male reproductive"
    FEMALE_REPRODUCTIVE = "FEMALE_REPRODUCTIVE", "Female reproductive"
    ENDOCRINE = "ENDOCRINE", "Endocrine"
    SKIN = "SKIN", "Skin"
    SPECIAL_SENSES = "SPECIAL_SENSES", "Special senses"
    UNKNOWN = "UNKNOWN", "Unclassified"


class SpotStation(models.Model):
    """One image-based exam station.

    This is the renamed and considerably richer successor to SteeplechaseQuestion. It
    backs both practice modes: a gross-anatomy station is a Steeplechase spot, a
    microscope field is a Histology spot, and they differ only by `kind`. Sharing one
    table means the session, timer, scoring, entitlement and analytics code is written
    once rather than duplicated per mode.

    Rows are produced by scripts/steeplechase/ and imported with
    `manage.py import_stations`. Anything the vision pass could not read confidently
    arrives with needs_review=True and is withheld from practice until a human clears it.
    """

    class Kind(models.TextChoices):
        GROSS_ANATOMY = "GROSS_ANATOMY", "Gross anatomy"
        HISTOLOGY = "HISTOLOGY", "Histology"
        RADIOGRAPH = "RADIOGRAPH", "Radiograph"
        MODEL = "MODEL", "Teaching model"

    id = models.CharField(max_length=50, primary_key=True)

    # Publishing to the platform catalogue is explicit; missing parents do not imply sharing.
    is_shared = models.BooleanField(default=False, db_index=True)

    kind = models.CharField(
        max_length=20, choices=Kind.choices, default=Kind.GROSS_ANATOMY, db_index=True
    )
    region = models.CharField(
        max_length=20,
        choices=AnatomicalRegion.choices,
        default=AnatomicalRegion.UNKNOWN,
        db_index=True,
    )
    histology_topic = models.CharField(
        max_length=24,
        choices=HistologyTopic.choices,
        default=HistologyTopic.UNKNOWN,
        db_index=True,
    )

    # Curriculum links (optional — stations are usable without them)
    subject = models.ForeignKey(
        Subject, on_delete=models.PROTECT, related_name='spot_stations', null=True, blank=True
    )
    block = models.ForeignKey(
        Block, on_delete=models.PROTECT, related_name='spot_stations', null=True, blank=True
    )

    # ---- Imagery -------------------------------------------------------
    image = CloudinaryField('image', resource_type='image', null=True, blank=True)
    image_url = models.URLField(blank=True)          # served path for the cropped station
    original_image_url = models.URLField(blank=True)  # uncropped source, for review
    specimen_label = models.CharField(max_length=200, blank=True)

    # Crop actually applied, as fractions of the original image (x0, y0, x1, y1).
    crop_box = models.JSONField(default=dict, blank=True)

    # ---- The marked structure -----------------------------------------
    # {"present": bool, "type": "pin|arrow|thread|tag|paint|probe|none",
    #  "x": 0..1, "y": 0..1, "description": str}  — coordinates are relative to the
    # CROPPED image so the frontend can overlay them directly.
    marker = models.JSONField(default=dict, blank=True)
    structure = models.CharField(max_length=200, blank=True)

    # ---- Questions -----------------------------------------------------
    prompt = models.TextField(help_text="The main question shown at this station")
    accepted_answers = models.JSONField(
        default=list, help_text="Normalised strings accepted as correct for the main question"
    )
    explanation = models.TextField(blank=True)

    # {"enabled": bool, "question": str, "options": [str x4],
    #  "correct_index": int, "explanation": str}
    supporting_question = models.JSONField(default=dict, blank=True)
    # {"enabled": bool, "statement": str, "answer": bool, "explanation": str}
    true_false_question = models.JSONField(default=dict, blank=True)

    # ---- Provenance and quality ---------------------------------------
    source_file = models.CharField(max_length=200, blank=True)
    source_page = models.IntegerField(default=0)
    transcribed_question = models.TextField(blank=True)
    station_number = models.IntegerField(null=True, blank=True)

    confidence = models.FloatField(default=0.0)
    needs_review = models.BooleanField(default=False, db_index=True)
    review_reason = models.TextField(blank=True)
    quality_flags = models.JSONField(default=list, blank=True)
    # Cleared by a human; only approved stations are served to students.
    is_approved = models.BooleanField(default=False, db_index=True)

    times_served = models.IntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['source_file', 'source_page', 'id']
        constraints = [models.CheckConstraint(
            condition=models.Q(is_shared=False) | models.Q(subject__isnull=True, block__isnull=True),
            name='shared_station_has_no_class_source',
        )]
        indexes = [
            models.Index(fields=['kind', 'region', 'is_approved']),
            models.Index(fields=['kind', 'histology_topic', 'is_approved']),
        ]

    def __str__(self):
        return f"{self.id} [{self.kind}/{self.region}] {self.prompt[:40]}"

    @property
    def is_playable(self) -> bool:
        """Whether this station can be put in front of a student."""
        return bool(self.is_approved and not self.needs_review and self.image_url and self.prompt and self.accepted_answers)

    @property
    def section(self) -> str:
        """The grouping students filter by: region for anatomy, tissue for histology."""
        if self.kind == self.Kind.HISTOLOGY:
            return self.histology_topic
        return self.region


# Legacy alias. The model was renamed from SteeplechaseQuestion to SpotStation when
# histology joined the same bank; this keeps older imports working.
SteeplechaseQuestion = SpotStation


# -------------------------
# QUIZ SYSTEM
# -------------------------
class QuizQuestion(models.Model):
    """Quiz questions (MCQ and Theory)"""
    QUESTION_TYPES = [
        ('mcq', 'Multiple Choice'),
        ('theory', 'Theory'),
    ]
    
    DIFFICULTY_LEVELS = [
        ('easy', 'Easy'),
        ('medium', 'Medium'),
        ('hard', 'Hard'),
    ]
    
    id = models.CharField(max_length=50, primary_key=True)
    question_type = models.CharField(max_length=10, choices=QUESTION_TYPES)
    difficulty = models.CharField(max_length=10, choices=DIFFICULTY_LEVELS, default='medium')
    
    # Link to curriculum
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='questions')
    block = models.ForeignKey(Block, on_delete=models.CASCADE, related_name='questions', null=True, blank=True)
    sub_block = models.ForeignKey(SubBlock, on_delete=models.CASCADE, related_name='questions', null=True, blank=True)
    
    # Question content
    question_text = models.TextField()
    explanation = models.TextField(blank=True)  # Explanation for the answer
    
    # For MCQ
    option_a = models.CharField(max_length=500, blank=True)
    option_b = models.CharField(max_length=500, blank=True)
    option_c = models.CharField(max_length=500, blank=True)
    option_d = models.CharField(max_length=500, blank=True)
    correct_option = models.CharField(max_length=1, blank=True)  # A, B, C, or D
    
    # For Theory
    model_answer = models.TextField(blank=True)  # Model answer for theory questions
    
    # Source tracking
    source_type = models.CharField(max_length=20, choices=[
        ('past_question', 'Past Question'),
        ('ai_generated', 'AI Generated'),
        ('manual', 'Manual'),
    ], default='ai_generated')
    source_material = models.ForeignKey(Material, on_delete=models.SET_NULL, null=True, blank=True)
    source_slide = models.ForeignKey(Slide, on_delete=models.SET_NULL, null=True, blank=True)

    # New fields for quiz examination system
    ideal_answer = models.TextField(blank=True, help_text='Ideal answer for theory questions - used by AI evaluation')
    marking_rubric = models.JSONField(default=list, blank=True, help_text='Structured marking criteria')
    maximum_marks = models.IntegerField(default=20, help_text='Maximum marks for theory questions')
    source_text = models.TextField(blank=True, help_text='Original slide text used to generate this question')
    source_page = models.PositiveIntegerField(null=True, blank=True)
    bank_key = models.CharField(max_length=64, blank=True, db_index=True)
    needs_review = models.BooleanField(default=True)
    review_reason = models.TextField(blank=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    question_options_order = models.JSONField(default=list, blank=True, help_text='Randomized option order')
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-created_at']
    
    def __str__(self):
        return f"{self.question_type.upper()} - {self.question_text[:50]}"


class Quiz(models.Model):
    """Quiz session"""
    id = models.CharField(max_length=50, primary_key=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='quizzes')
    
    # Quiz configuration
    quiz_type = models.CharField(max_length=10, choices=[('mcq', 'MCQ'), ('theory', 'Theory')])
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='quizzes', null=True, blank=True)
    block = models.ForeignKey(Block, on_delete=models.CASCADE, related_name='quizzes', null=True, blank=True)
    sub_block = models.ForeignKey(SubBlock, on_delete=models.CASCADE, related_name='quizzes', null=True, blank=True)
    
    questions = models.ManyToManyField(QuizQuestion, related_name='quizzes')
    total_questions = models.IntegerField(default=0)
    
    # Results
    score = models.IntegerField(default=0)
    completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['-created_at']
    
    def __str__(self):
        return f"{self.user.username} - {self.quiz_type.upper()} - {self.created_at.date()}"


class QuizAnswer(models.Model):
    """User's answer to a quiz question"""
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='answers')
    question = models.ForeignKey(QuizQuestion, on_delete=models.CASCADE)
    
    # User's answer
    selected_option = models.CharField(max_length=1, blank=True)  # For MCQ
    text_answer = models.TextField(blank=True)  # For Theory
    
    is_correct = models.BooleanField(default=False)  # For MCQ
    ai_score = models.IntegerField(null=True, blank=True)  # For Theory (0-100)
    ai_feedback = models.TextField(blank=True)  # AI feedback for theory answers
    
    time_taken_seconds = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        unique_together = ['quiz', 'question']
    
    def __str__(self):
        return f"{self.quiz.user.username} - Q{self.question.id}"


# -------------------------
# SLIDE DECK & PAGE RENDERING
# -------------------------
class SlideDeck(models.Model):
    """Uploaded document (PDF, PPTX, DOCX, PPT)"""
    PROCESSING_STATUS = [
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]
    
    FILE_TYPES = [
        ('pdf', 'PDF'),
        ('pptx', 'PowerPoint PPTX'),
        ('ppt', 'PowerPoint PPT'),
        ('docx', 'Word Document'),
    ]
    
    # Null is legacy/unassigned, never shared access. Ownership is assigned by a reviewed migration.
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.PROTECT,
                                    null=True, blank=True, editable=False, related_name='+')
    id = models.CharField(max_length=50, primary_key=True)
    title = models.CharField(max_length=200)
    
    # Original file
    original_file = CloudinaryField('original_file', resource_type='auto')
    asset = models.ForeignKey(MediaAsset, on_delete=models.PROTECT, null=True, blank=True, related_name='decks')
    file_type = models.CharField(max_length=10, choices=FILE_TYPES)
    file_size = models.BigIntegerField(default=0)  # in bytes
    
    # Converted formats (stored in Cloudinary)
    converted_pptx = CloudinaryField('converted_pptx', null=True, blank=True, resource_type='auto')
    converted_pdf = CloudinaryField('converted_pdf', null=True, blank=True, resource_type='auto')
    
    # Metadata
    uploaded_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='uploaded_decks')
    processing_status = models.CharField(max_length=20, choices=PROCESSING_STATUS, default='pending')
    processing_error = models.TextField(blank=True)
    processing_token = models.UUIDField(null=True, blank=True, editable=False)
    processing_lease_until = models.DateTimeField(null=True, blank=True, editable=False)
    processing_attempts = models.PositiveSmallIntegerField(default=0, editable=False)
    next_attempt_at = models.DateTimeField(null=True, blank=True, editable=False)
    processing_progress = models.JSONField(default=dict, blank=True, editable=False)
    text_extraction = models.JSONField(default=dict, blank=True)
    curriculum_slide = models.OneToOneField(
        Slide, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='standalone_deck', editable=False,
    )
    
    # Stats
    page_count = models.IntegerField(default=0)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-created_at']
    
    def __str__(self):
        return f"{self.title} ({self.file_type})"
    
    @property
    def is_processing(self):
        return self.processing_status == 'processing'
    
    @property
    def is_completed(self):
        return self.processing_status == 'completed'
    
    @property
    def has_failed(self):
        return self.processing_status == 'failed'


class DocumentIndexJob(models.Model):
    """Resumable AI reading, independent of render success and student credit requests."""
    slide = models.OneToOneField(Slide, null=True, blank=True, on_delete=models.CASCADE, related_name='index_job')
    deck = models.OneToOneField(SlideDeck, null=True, blank=True, on_delete=models.CASCADE, related_name='index_job')
    personal = models.OneToOneField('PersonalDocument', null=True, blank=True, on_delete=models.CASCADE,
                                    related_name='index_job')
    status = models.CharField(max_length=16, default='pending')
    source_key = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    lease_token = models.UUIDField(null=True, editable=False)
    lease_expires_at = models.DateTimeField(null=True)
    next_attempt_at = models.DateTimeField(null=True)
    error_code = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.CheckConstraint(
            condition=(models.Q(slide__isnull=False, deck__isnull=True, personal__isnull=True) |
                       models.Q(slide__isnull=True, deck__isnull=False, personal__isnull=True) |
                       models.Q(slide__isnull=True, deck__isnull=True, personal__isnull=False)),
            name='document_index_one_source')]
        indexes = [models.Index(fields=['status', 'next_attempt_at'], name='document_index_due')]


class DeckReadingProgress(models.Model):
    study = models.JSONField(default=dict, blank=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='deck_reading_progress')
    deck = models.ForeignKey(SlideDeck, on_delete=models.CASCADE, related_name='reading_progress')
    current_page = models.PositiveIntegerField(default=1)
    total_seconds = models.PositiveIntegerField(default=0)
    completed = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'deck'], name='unique_deck_reader_progress')]


class DeckReadingCheckpoint(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='+')
    deck = models.ForeignKey(SlideDeck, on_delete=models.CASCADE, related_name='+')
    request_id = models.UUIDField()
    current_page = models.PositiveIntegerField()
    seconds = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'request_id'], name='unique_deck_reading_request')]


class SlidePage(models.Model):
    """Rendered page from a slide deck"""
    deck = models.ForeignKey(SlideDeck, on_delete=models.CASCADE, related_name='pages')
    
    slide_number = models.IntegerField()  # 1-based page number
    
    # Rendered image (stored in Cloudinary)
    image = CloudinaryField('image', resource_type='image')
    asset = models.ForeignKey(MediaAsset, on_delete=models.PROTECT, null=True, blank=True, related_name='pages')
    image_url = models.URLField(blank=True)  # Fallback URL
    
    # Image dimensions
    width = models.IntegerField(default=0)
    height = models.IntegerField(default=0)
    
    # Extracted text from this page
    extracted_text = models.TextField(blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        unique_together = ['deck', 'slide_number']
        ordering = ['slide_number']
    
    def __str__(self):
        return f"{self.deck.title} - Page {self.slide_number}"
    
    @property
    def get_image_url(self):
        """Return Cloudinary URL if image exists, otherwise return image_url"""
        if self.asset_id:
            from .private_media import asset_url
            return asset_url(self.asset) if self.asset.class_group_id == self.deck.class_group_id else ''
        if self.image:
            return self.image.url
        return self.image_url


# -------------------------
# RAG SYSTEM - CHUNKS & EMBEDDINGS
# -------------------------
class SlideChunk(models.Model):
    """Text chunks from slides for RAG retrieval"""
    slide = models.ForeignKey(Slide, on_delete=models.CASCADE, related_name='chunks')
    chunk_index = models.IntegerField()  # Order of chunk in the slide
    text = models.TextField()  # The actual text content
    page_number = models.IntegerField(null=True, blank=True)  # Source page
    word_count = models.IntegerField(default=0)
    
    # Embedding vector stored as JSON array
    embedding = models.JSONField(null=True, blank=True)  # Store as list of floats
    
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['slide', 'chunk_index']
        indexes = [
            models.Index(fields=['slide', 'chunk_index']),
        ]
    
    def __str__(self):
        return f"{self.slide.title} - Chunk {self.chunk_index}"


class SlideChatMessage(models.Model):
    """
    Persisted AI chat history scoped per student and source.
    """
    ROLES = [
        ('user', 'User'),
        ('assistant', 'Assistant'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='slide_chat_messages')
    slide = models.ForeignKey(Slide, on_delete=models.CASCADE, related_name='chat_messages', null=True, blank=True)
    deck = models.ForeignKey(SlideDeck, on_delete=models.CASCADE, related_name='chat_messages', null=True, blank=True)
    library_class = models.ForeignKey('accounts.ClassGroup', on_delete=models.CASCADE,
                                      null=True, blank=True, related_name='+')
    sources = models.JSONField(default=list, blank=True)

    role = models.CharField(max_length=10, choices=ROLES)
    content = models.TextField()

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']
        indexes = [
            models.Index(fields=['user', 'slide', 'created_at']),
            models.Index(fields=['user', 'deck', 'created_at'], name='chat_deck_history_idx'),
            models.Index(fields=['user', 'created_at']),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(slide__isnull=True) | models.Q(deck__isnull=True),
                name='chat_message_one_content_source',
            ),
        ]

    def __str__(self):
        return f"{self.user.username} [{self.role}] {self.content[:40]}"


class UploadReceipt(models.Model):
    """A user's upload intent survives response loss and deletion of its result."""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    request_id = models.UUIDField()
    kind = models.CharField(max_length=16)
    fingerprint = models.CharField(max_length=64)
    completed = models.BooleanField(default=False)
    slide = models.ForeignKey('Slide', null=True, blank=True, on_delete=models.SET_NULL)
    deck = models.ForeignKey('SlideDeck', null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'request_id'], name='unique_user_upload_request')]


class SlideProcessingStatus(models.Model):
    """Track which slides have been chunked and embedded"""
    slide = models.OneToOneField(Slide, on_delete=models.CASCADE, related_name='processing_status', primary_key=True)
    
    # Processing status
    status = models.CharField(max_length=20, choices=[
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ], default='pending')
    
    # RAG processing status
    is_chunked = models.BooleanField(default=False)
    is_embedded = models.BooleanField(default=False)
    chunk_count = models.IntegerField(default=0)
    
    # Content extraction status
    content_extracted = models.BooleanField(default=False)
    rag_processed = models.BooleanField(default=False)
    
    # Timestamps
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    
    # Error tracking
    error_message = models.TextField(blank=True)
    processing_token = models.UUIDField(null=True, blank=True, editable=False)
    processing_lease_until = models.DateTimeField(null=True, blank=True, editable=False)
    processing_attempts = models.PositiveSmallIntegerField(default=0, editable=False)
    next_attempt_at = models.DateTimeField(null=True, blank=True, editable=False)
    processing_progress = models.JSONField(default=dict, blank=True, editable=False)
    
    def __str__(self):
        return f"{self.slide.title} - Status: {self.status}, Chunked: {self.is_chunked}, Embedded: {self.is_embedded}"

# -------------------------
# QUIZ EXAMINATION SYSTEM
# -------------------------
class FormalAssessment(models.Model):
    """Private class paper. Published content is immutable through the assessment API."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.PROTECT)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    title = models.CharField(max_length=200)
    duration_minutes = models.PositiveSmallIntegerField()
    mcq_count = models.PositiveSmallIntegerField(default=0)
    theory_count = models.PositiveSmallIntegerField(default=0)
    questions = models.JSONField(default=list)
    has_ai_questions = models.BooleanField(default=False)
    ai_reviewed_at = models.DateTimeField(null=True, blank=True)
    ai_reviewed_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True,
                                      related_name='reviewed_assessments')
    revision = models.PositiveIntegerField(default=1)
    published_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    answers_released_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.CheckConstraint(condition=models.Q(mcq_count__lte=50, theory_count__lte=5,
                duration_minutes__gte=1, duration_minutes__lte=150), name='formal_assessment_limits'),
        ]


class AssessmentDraftJob(models.Model):
    """Private suggestions, pinned to a saved paper revision and verified source versions."""
    paper = models.ForeignKey(FormalAssessment, on_delete=models.CASCADE, related_name='draft_jobs')
    base_revision = models.PositiveIntegerField()
    difficulty = models.CharField(max_length=10)
    sources = models.JSONField(default=list)
    plan = models.JSONField(default=list)
    questions = models.JSONField(default=list)
    status = models.CharField(max_length=20, default='pending')
    attempts = models.PositiveIntegerField(default=0)
    total_runs = models.PositiveIntegerField(default=0)
    lease_token = models.UUIDField(null=True, editable=False)
    lease_expires_at = models.DateTimeField(null=True)
    next_attempt_at = models.DateTimeField(null=True)
    error_code = models.CharField(max_length=40, blank=True)
    applied_revision = models.PositiveIntegerField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=['status', 'next_attempt_at'])]


class QuizAttempt(models.Model):
    """Formal quiz/examination attempt with timing and configuration"""
    STATUS_CHOICES = [
        ("in_progress", "In Progress"),
        ("submitted", "Submitted"),
        ("auto_submitted", "Auto-Submitted"),
        ("expired", "Expired"),
    ]
    
    id = models.CharField(max_length=50, primary_key=True)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="quiz_attempts")
    assessment = models.ForeignKey(FormalAssessment, on_delete=models.PROTECT, null=True, blank=True,
                                   related_name='attempts')
    snapshot_class = models.ForeignKey('accounts.ClassGroup', on_delete=models.PROTECT, null=True, blank=True,
                                       editable=False, related_name='snapshot_attempts')
    
    # Configuration
    subject = models.ForeignKey(Subject, on_delete=models.SET_NULL, related_name="quiz_attempts", null=True, blank=True)
    block = models.ForeignKey(Block, on_delete=models.SET_NULL, related_name="quiz_attempts", null=True, blank=True)
    sub_block = models.ForeignKey(SubBlock, on_delete=models.SET_NULL, related_name="quiz_attempts", null=True, blank=True)
    topic = models.ForeignKey(Topic, on_delete=models.SET_NULL, related_name="quiz_attempts", null=True, blank=True)
    slide = models.ForeignKey(Slide, on_delete=models.SET_NULL, related_name="quiz_attempts", null=True, blank=True)
    
    # Exam type and configuration
    exam_type = models.CharField(max_length=20, choices=[
        ("practice", "Practice"),
        ("timed", "Timed Exam"),
        ("untimed", "Untimed Exam"),
        ("mock", "Mock Exam"),
        ("formal", "Formal Exam"),
    ])
    is_timed = models.BooleanField(default=False)
    duration_minutes = models.IntegerField(null=True, blank=True)
    
    # Question configuration stored as JSON
    configuration = models.JSONField(default=dict)
    
    # Ordered question IDs to preserve randomization
    question_ids = models.JSONField(default=list, help_text="Ordered list of question IDs")
    question_snapshots = models.JSONField(default=list, editable=False, help_text="Private versioned question and answer snapshots")
    flagged_questions = models.JSONField(default=list, help_text="List of flagged question IDs")
    
    # Status and timing
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="in_progress")
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    deadline = models.DateTimeField(null=True, blank=True)
    
    # Scoring
    mcq_score = models.IntegerField(default=0)
    mcq_total = models.IntegerField(default=0)
    theory_score = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    theory_total = models.IntegerField(default=0)
    overall_percentage = models.FloatField(default=0.0)
    
    # Theory evaluation status
    theory_grading_pending = models.BooleanField(default=False)
    theory_grading_completed = models.BooleanField(default=False)
    
    analysis_data = models.JSONField(default=dict, blank=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=['user', 'assessment'], name='one_formal_attempt_per_student')]
        indexes = [
            models.Index(fields=["user", "status"]),
            models.Index(fields=["user", "created_at"]),
            models.Index(fields=["status", "deadline"]),
        ]
    
    def __str__(self):
        return f"{self.user.username} - {self.exam_type} - {self.created_at.date()}"
    
    @property
    def is_expired(self):
        """Check if timed exam has expired"""
        if self.is_timed and self.deadline and self.status == "in_progress":
            from django.utils import timezone
            return timezone.now() >= self.deadline
        return False
    
    @property
    def theory_grading_complete(self):
        """Check if all theory questions have been graded"""
        return not self.theory_grading_pending or self.theory_grading_completed

class QuizAttemptResponse(models.Model):
    """Individual question response within a quiz attempt"""
    AI_EVALUATION_STATUS = [
        ("pending", "Pending"),
        ("processing", "Processing"),
        ("completed", "Completed"),
        ("failed", "Failed"),
    ]
    
    attempt = models.ForeignKey(QuizAttempt, on_delete=models.CASCADE, related_name="responses")
    question = models.ForeignKey(QuizQuestion, on_delete=models.CASCADE, null=True, blank=True)
    # Formal questions live only in the paper/attempt snapshots, never in public banks.
    snapshot_question_id = models.CharField(max_length=50, blank=True, default='')
    
    # MCQ Response
    selected_option = models.CharField(max_length=1, blank=True, help_text="A, B, C, or D for MCQ questions")
    is_correct = models.BooleanField(null=True, blank=True, help_text="True/False for MCQ, null for theory")
    
    # Theory Response
    text_answer = models.TextField(blank=True, help_text="Written answer for theory questions")
    
    # AI Evaluation (for theory questions)
    ai_evaluation_status = models.CharField(max_length=20, choices=AI_EVALUATION_STATUS, default="pending")
    ai_score = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True, help_text="AI-assigned score out of maximum marks")
    grading_evidence = models.JSONField(default=dict, editable=False)
    ai_feedback = models.JSONField(default=dict, blank=True, help_text="Structured AI feedback")
    ai_rubric_breakdown = models.JSONField(default=list, blank=True, help_text="Detailed rubric scoring breakdown")
    ai_evaluation_attempts = models.IntegerField(default=0, help_text="Number of AI evaluation retry attempts")
    
    # Metadata
    answered_at = models.DateTimeField(null=True, blank=True)
    time_taken_seconds = models.IntegerField(default=0)
    is_flagged = models.BooleanField(default=False)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        unique_together = ["attempt", "question"]
        constraints = [
            models.UniqueConstraint(fields=['attempt', 'snapshot_question_id'],
                condition=~models.Q(snapshot_question_id=''), name='unique_snapshot_response'),
            models.CheckConstraint(condition=(models.Q(question__isnull=False, snapshot_question_id='') |
                (models.Q(question__isnull=True) & ~models.Q(snapshot_question_id=''))), name='response_question_reference'),
        ]
        indexes = [
            models.Index(fields=["attempt", "question"]),
            models.Index(fields=["attempt", "ai_evaluation_status"]),
            models.Index(fields=["question", "is_correct"]),
        ]
    
    def __str__(self):
        return f"{self.attempt.user.username} - {self.question_id or self.snapshot_question_id}"
    
    @property
    def needs_ai_evaluation(self):
        """Check if response needs AI evaluation"""
        return (
            self.question_id is not None and self.question.question_type == "theory"
            and self.text_answer.strip() 
            and self.ai_evaluation_status == "pending"
        )
    
    @property
    def is_ai_evaluation_complete(self):
        """Check if AI evaluation is complete"""
        return self.ai_evaluation_status == "completed"


class AssessmentGradingJob(models.Model):
    """Durable work queue; the lease token fences off late or duplicate workers."""
    attempt = models.OneToOneField(QuizAttempt, on_delete=models.CASCADE, related_name='grading_job')
    status = models.CharField(max_length=20, default='pending', choices=[
        ('pending', 'Queued'), ('running', 'Grading'), ('retry_wait', 'Retry scheduled'),
        ('failed', 'Needs retry'), ('completed', 'Completed')])
    attempts = models.PositiveIntegerField(default=0)
    total_runs = models.PositiveIntegerField(default=0)
    lease_token = models.UUIDField(null=True, editable=False)
    lease_expires_at = models.DateTimeField(null=True)
    next_attempt_at = models.DateTimeField(null=True)
    error_code = models.CharField(max_length=50, blank=True)
    completed_at = models.DateTimeField(null=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=['status', 'next_attempt_at'])]


# -------------------------
# FLASHCARD SYSTEM
# -------------------------
class Flashcard(models.Model):
    """A user's flashcard — created manually or auto-generated from quiz mistakes."""

    SOURCE_CHOICES = [
        ("manual", "Manual"),
        ("quiz_mistake", "Quiz Mistake"),
        ("ai", "AI Generated"),
        ("pdf", "PDF"),
        ("lecture_note", "Lecture Note"),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="flashcards")

    # Curriculum links (optional)
    subject = models.ForeignKey(Subject, on_delete=models.SET_NULL, null=True, blank=True, related_name="flashcards")
    block = models.ForeignKey(Block, on_delete=models.SET_NULL, null=True, blank=True, related_name="flashcards")
    sub_block = models.ForeignKey(SubBlock, on_delete=models.SET_NULL, null=True, blank=True, related_name="flashcards")
    topic = models.ForeignKey(Topic, on_delete=models.SET_NULL, null=True, blank=True, related_name="flashcards")

    # Source quiz question (for auto-generated cards)
    source_question = models.ForeignKey(
        QuizQuestion,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="generated_flashcards",
    )
    source_slide = models.ForeignKey(
        Slide,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="generated_flashcards",
    )

    front = models.TextField()
    back = models.TextField()
    explanation = models.TextField(blank=True)

    source = models.CharField(max_length=30, choices=SOURCE_CHOICES, default="manual")

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            # One auto-generated card per user per source question (quiz mistakes only)
            models.UniqueConstraint(
                fields=["user", "source_question"],
                condition=models.Q(source="quiz_mistake"),
                name="unique_quiz_mistake_flashcard_per_user",
            ),
            models.UniqueConstraint(
                fields=["user", "source_slide", "front"],
                condition=models.Q(source="ai", source_slide__isnull=False),
                name="unique_ai_flashcard_source_front",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "source"]),
            models.Index(fields=["user", "subject"]),
            models.Index(fields=["user", "topic"]),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.front[:50]} ({self.source})"


class FlashcardGenerationJob(models.Model):
    STATUS_CHOICES = [
        ("queued", "Queued"),
        ("running", "Running"),
        ("failed", "Failed"),
        ("completed", "Completed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="flashcard_generation_jobs")
    slide = models.ForeignKey(Slide, on_delete=models.CASCADE, related_name="flashcard_generation_jobs")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="queued", db_index=True)
    requested_count = models.PositiveSmallIntegerField()
    generated_count = models.PositiveSmallIntegerField(default=0)
    error_message = models.CharField(max_length=500, blank=True)
    reservation = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    processing_lease_until = models.DateTimeField(null=True, blank=True, editable=False)
    processing_token = models.UUIDField(null=True, blank=True, editable=False)
    next_attempt_at = models.DateTimeField(null=True, blank=True, db_index=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    tokens_used = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "created_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "slide"],
                condition=models.Q(status__in=["queued", "running"]),
                name="unique_active_flashcard_job_per_user_slide",
            ),
        ]


class FlashcardProgress(models.Model):
    """SM-2 spaced repetition state for a user's flashcard."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="flashcard_progress")
    flashcard = models.ForeignKey(Flashcard, on_delete=models.CASCADE, related_name="progress_records")

    due_date = models.DateTimeField(default=timezone.now)
    interval = models.IntegerField(default=0)        # days until next review
    repetitions = models.IntegerField(default=0)     # successful reviews in a row
    ease_factor = models.FloatField(default=2.5)     # SM-2 ease factor
    last_reviewed = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ["user", "flashcard"]
        ordering = ["due_date"]
        indexes = [
            models.Index(fields=["user", "due_date"]),
        ]

    def __str__(self):
        return f"{self.user.username} — card {self.flashcard_id} due {self.due_date.date()}"

    @property
    def is_due(self):
        return timezone.now() >= self.due_date


class FlashcardReview(models.Model):
    """History record of a single review session for analytics."""

    RATING_CHOICES = [
        ("again", "Again"),
        ("hard", "Hard"),
        ("good", "Good"),
        ("easy", "Easy"),
    ]

    progress = models.ForeignKey(FlashcardProgress, on_delete=models.CASCADE, related_name="reviews")
    rating = models.CharField(max_length=10, choices=RATING_CHOICES)
    reviewed_at = models.DateTimeField(auto_now_add=True)
    previous_interval = models.IntegerField(default=0)
    next_interval = models.IntegerField(default=0)

    class Meta:
        ordering = ["-reviewed_at"]

    def __str__(self):
        return f"{self.progress.user.username} — {self.rating} — {self.reviewed_at.date()}"


# -------------------------
# SOCIAL & COMPETITION (PHASE 4)
# -------------------------
class FriendChallenge(models.Model):
    """1-on-1 friend challenges."""
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('accepted', 'Accepted'),
        ('completed', 'Completed'),
        ('declined', 'Declined'),
    ]

    challenger = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sent_challenges')
    challenged = models.ForeignKey(User, on_delete=models.CASCADE, related_name='received_challenges')
    topic = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    challenger_score = models.IntegerField(default=0)
    challenged_score = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.challenger.username} vs {self.challenged.username} - {self.status}"


class BrainBattle(models.Model):
    """Live synchronous class-wide quizzes."""
    STATUS_CHOICES = [
        ('scheduled', 'Scheduled'),
        ('active', 'Active'),
        ('completed', 'Completed'),
    ]
    DIFFICULTY_CHOICES = [
        ('easy', 'Easy'),
        ('medium', 'Medium'),
        ('hard', 'Hard'),
        ('mixed', 'Mixed'),
    ]

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    topic = models.CharField(max_length=200, blank=True, help_text="Topic for AI question generation")

    # The shareable join code. Battles used to be discoverable only by class group, so
    # there was nothing for a host to share and no way to play across classes.
    code = models.CharField(
        max_length=8, unique=True, db_index=True, blank=True,
        help_text="Short code participants type to join",
    )

    difficulty = models.CharField(max_length=20, choices=DIFFICULTY_CHOICES, default='mixed')
    time_per_question = models.IntegerField(default=20, help_text="Seconds per question")
    
    linked_subject = models.ForeignKey('Subject', on_delete=models.SET_NULL, null=True, blank=True, related_name='battles')
    linked_block = models.ForeignKey('Block', on_delete=models.SET_NULL, null=True, blank=True, related_name='battles')
    linked_sub_block = models.ForeignKey('SubBlock', on_delete=models.SET_NULL, null=True, blank=True, related_name='battles')
    linked_topic = models.ForeignKey('Topic', on_delete=models.SET_NULL, null=True, blank=True, related_name='battles')

    questions = models.JSONField(default=list, blank=True, help_text="List of AI-generated questions")
    current_question_index = models.IntegerField(default=-1, help_text="-1 means not started")
    current_question_started_at = models.DateTimeField(null=True, blank=True)
    current_question_revealed_at = models.DateTimeField(null=True, blank=True)
    
    class_group = models.ForeignKey('accounts.ClassGroup', on_delete=models.CASCADE, related_name='brain_battles')
    host = models.ForeignKey(User, on_delete=models.CASCADE, related_name='hosted_battles')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='scheduled')
    start_time = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.title} ({self.code or 'no code'})"

    @staticmethod
    def generate_code() -> str:
        """A short, unambiguous code someone can read aloud.

        Excludes characters that are easily confused when typed from a screenshot or
        dictated across a lecture hall: O/0, I/1/L, S/5, B/8.
        """
        import random
        import string

        alphabet = "".join(
            c for c in string.ascii_uppercase + string.digits
            if c not in "O0I1LS5B8"
        )
        while True:
            code = "".join(random.choices(alphabet, k=6))
            if not BrainBattle.objects.filter(code=code).exists():
                return code

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = self.generate_code()
        super().save(*args, **kwargs)

    @property
    def question_count(self) -> int:
        return len(self.questions or [])

    @property
    def is_joinable(self) -> bool:
        """New competitors may join only before the host starts the battle."""
        return self.status == "scheduled"


class BattleParticipant(models.Model):
    """Tracks a user's participation and score in a BrainBattle."""
    battle = models.ForeignKey(BrainBattle, on_delete=models.CASCADE, related_name='participants')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='battle_participations')
    score = models.IntegerField(default=0)
    correct_count = models.IntegerField(default=0)
    answered_count = models.IntegerField(default=0)
    joined_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ['battle', 'user']
        ordering = ['-score', 'joined_at']

    def __str__(self):
        return f"{self.user.username} in {self.battle.title} - Score: {self.score}"

    @property
    def accuracy(self) -> float | None:
        if not self.answered_count:
            return None
        return self.correct_count / self.answered_count


class BattleAnswer(models.Model):
    """One participant's answer to one question in a battle.

    Recording answers individually is what makes scoring trustworthy: the score is
    derived here rather than accepted from the client, and the unique constraint stops a
    participant submitting the same question twice to inflate their total.
    """

    participant = models.ForeignKey(
        BattleParticipant, on_delete=models.CASCADE, related_name='answers'
    )
    question_index = models.IntegerField()

    selected_index = models.IntegerField(null=True, blank=True)
    is_correct = models.BooleanField(default=False)
    # Faster correct answers are worth more, so the time is part of the record.
    seconds_taken = models.FloatField(default=0)
    points = models.IntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ['participant', 'question_index']
        ordering = ['question_index']

    def __str__(self):
        return f"{self.participant.user.username} Q{self.question_index} ({self.points} pts)"


class PersonalSection(models.Model):
    """One student's subject → block → optional sub-block → topic tree."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(User, on_delete=models.CASCADE)
    parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.CASCADE)
    kind = models.CharField(max_length=12)
    name = models.CharField(max_length=160)

    class Meta:
        ordering = ['name', 'pk']


class PersonalDocument(models.Model):
    """Private original with an owner-only curriculum, page index and study sets."""
    document_kind = models.CharField(max_length=16, choices=DocumentKind.choices, default=DocumentKind.SLIDES)
    source_digest = models.CharField(max_length=64, null=True, editable=False, db_index=True)
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='personal_documents')
    title = models.CharField(max_length=200)
    file_type = models.CharField(max_length=4)
    size = models.PositiveIntegerField()
    public_id = models.CharField(max_length=512, unique=True)
    section = models.ForeignKey(PersonalSection, null=True, blank=True, on_delete=models.SET_NULL)
    content_data = models.JSONField(default=dict, blank=True)
    study = models.JSONField(default=dict, blank=True)
    pages = models.PositiveIntegerField()
    page = models.PositiveIntegerField(default=1)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated']


class PersonalPageImage(models.Model):
    """Private Office previews and temporary inputs for PDF image recognition."""
    document = models.ForeignKey(PersonalDocument, on_delete=models.CASCADE, related_name='images')
    number = models.PositiveIntegerField()
    jpeg = models.BinaryField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=['document', 'number'], name='personal_page_number')]
