from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from .models import (
    Profile, School, ClassGroup, OnboardingQuestion, 
    OnboardingResponse, Announcement, PaymentTransaction, ExamCountdown
)

class CustomTokenRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        try:
            return super().validate(attrs)
        except User.DoesNotExist:
            raise AuthenticationFailed("User not found or has been deleted.")


class SchoolSerializer(serializers.ModelSerializer):
    class Meta:
        model = School
        fields = ['id', 'name']


class ClassGroupSerializer(serializers.ModelSerializer):
    school_name = serializers.CharField(source='school.name', read_only=True)
    class_heads = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()

    class Meta:
        model = ClassGroup
        fields = ['id', 'code', 'school', 'school_name', 'set_name', 
                  'class_heads', 'member_count', 'created_at']
        read_only_fields = ['code']

    def get_class_heads(self, obj):
        return [{
            'id': head.id,
            'name': head.get_full_name(),
            'email': head.email
        } for head in obj.class_heads.all()]
    
    def get_member_count(self, obj):
        return obj.members.count()


class ClassMemberSerializer(serializers.ModelSerializer):
    """Serializer for class roster member listing"""
    user = serializers.SerializerMethodField()
    profile_image = serializers.CharField(source='photo_url', read_only=True, allow_null=True)
    role = serializers.CharField(source='class_role', read_only=True)
    total_points = serializers.SerializerMethodField()
    streak_days = serializers.SerializerMethodField()
    rank = serializers.SerializerMethodField()

    class Meta:
        model = Profile
        fields = [
            'id', 'user', 'profile_image', 'photo_url', 'role', 'class_role',
            'platform_role', 'total_points', 'streak_days', 'rank'
        ]

    def get_user(self, obj):
        u = obj.user
        return {
            'id': u.id,
            'first_name': u.first_name,
            'last_name': u.last_name,
            'email': u.email,
            'username': u.username,
        }

    def get_total_points(self, obj):
        stats = getattr(obj.user, 'stats', None)
        return getattr(stats, 'points', 0) if stats else 0

    def get_streak_days(self, obj):
        streaks = self.context.get('_roster_streaks', {})
        if obj.user_id in streaks:
            return streaks[obj.user_id]
        from learning.progress_evidence import summary
        return summary(obj.user, self.context)['current_streak']

    def get_rank(self, obj):
        stats = getattr(obj.user, 'stats', None)
        return getattr(stats, 'rank', None) if stats else None


class ProfileSerializer(serializers.ModelSerializer):
    folder_import = serializers.BooleanField(default=True, read_only=True)
    past_questions = serializers.BooleanField(default=True, read_only=True)
    personal_study = serializers.BooleanField(default=True, read_only=True)
    personal_documents = serializers.BooleanField(default=True, read_only=True)
    user_id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.CharField(source='user.email', read_only=True)
    full_name = serializers.CharField(source='user.get_full_name', read_only=True)
    school_name = serializers.CharField(source='school.name', read_only=True)
    class_code = serializers.CharField(source='class_group.code', read_only=True)
    is_premium = serializers.BooleanField(read_only=True)
    can_access_app = serializers.BooleanField(read_only=True)
    # Derive the same streak as analytics instead of trusting either legacy cache.
    streak = serializers.SerializerMethodField()

    is_superuser = serializers.BooleanField(source='user.is_superuser', read_only=True)
    is_staff = serializers.BooleanField(source='user.is_staff', read_only=True)
    is_platform_admin = serializers.SerializerMethodField()

    def get_is_platform_admin(self, obj):
        from .permissions import has_platform_admin_access
        return has_platform_admin_access(obj.user)

    def get_streak(self, obj) -> int:
        from learning.progress_evidence import summary
        return summary(obj.user, self.context)['current_streak']

    class Meta:
        model = Profile
        fields = ['id', 'user_id', 'username', 'email', 'full_name', 'photo_url', 'class_role',
                  'school', 'school_name', 'set_name', 'class_group', 'class_code',
                  'study_phase', 'study_stage', 'on_posting',
                  'subscription_tier', 'subscription_expires_at', 'is_premium',
                  'onboarding_completed', 'email_verified', 'class_head_verified',
                  'class_head_verification_requested', 'class_head_rejection_reason',
                  'personal_documents', 'personal_study', 'past_questions', 'folder_import', 'can_access_app', 'streak', 'created_at', 'is_superuser', 'is_staff', 'is_platform_admin']
        read_only_fields = ['subscription_tier', 'subscription_expires_at', 'email_verified',
                            'class_head_verified', 'class_head_verification_requested',
                            'is_superuser', 'is_staff']


class StudyPathSerializer(serializers.Serializer):
    # Older clients may omit the whole group. Never infer a stage from a class name.
    study_phase = serializers.ChoiceField(choices=Profile.Phase.choices, required=False)
    study_stage = serializers.ChoiceField(choices=Profile.Stage.choices, required=False)
    on_posting = serializers.BooleanField(required=False)

    def validate(self, attrs):
        fields = {'study_phase', 'study_stage', 'on_posting'}
        if fields.intersection(attrs) and not fields.issubset(attrs):
            raise serializers.ValidationError('Choose a phase, study stage and posting status together.')
        return attrs


class UpdateProfileSerializer(StudyPathSerializer):
    """Serializer for updating user profile"""
    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    photo_url = serializers.URLField(required=False, allow_blank=True)

    def validate_first_name(self, value):
        if value and not value.strip():
            raise serializers.ValidationError("First name cannot be empty.")
        return value.strip() if value else value

    def validate_last_name(self, value):
        if value is not None:
            return value.strip()
        return value


class SignupSerializer(serializers.Serializer):
    """Email/password signup"""
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, validators=[validate_password])
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)

    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("User with this email already exists.")
        return value

    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data['email'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data['first_name'],
            last_name=validated_data['last_name']
        )
        return user


class LoginSerializer(serializers.Serializer):
    """Email/password login"""
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


class GoogleAuthSerializer(serializers.Serializer):
    """Google OAuth"""
    token = serializers.CharField()


class OnboardingQuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = OnboardingQuestion
        fields = ['id', 'question_text', 'question_type', 'options', 'order']


class OnboardingResponseSerializer(serializers.ModelSerializer):
    question_text = serializers.CharField(source='question.question_text', read_only=True)

    class Meta:
        model = OnboardingResponse
        fields = ['id', 'question', 'question_text', 'answer', 'created_at', 'updated_at']
        read_only_fields = ['created_at', 'updated_at']


class OnboardingSubmitSerializer(StudyPathSerializer):
    """Submit all onboarding data at once"""
    class_role = serializers.ChoiceField(choices=['student', 'class_head'])
    school_name = serializers.CharField(max_length=200)
    set_name = serializers.CharField(max_length=100)
    class_code = serializers.CharField(max_length=6, required=False, allow_blank=True)
    responses = serializers.ListField(
        child=serializers.DictField(child=serializers.CharField()),
        required=False
    )

    def validate_class_code(self, value):
        """Validate class code if provided"""
        if value and value.strip():
            code = value.strip().upper()
            if not ClassGroup.objects.filter(code=code, is_active=True).exists():
                raise serializers.ValidationError("Invalid class code.")
            return code
        return value


class JoinClassSerializer(serializers.Serializer):
    """Join class with code"""
    class_code = serializers.CharField(max_length=6)

    def validate_class_code(self, value):
        value = value.strip().upper()
        if not ClassGroup.objects.filter(code=value, is_active=True).exists():
            raise serializers.ValidationError("Invalid or inactive class code.")
        return value


class AnnouncementSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    class_code = serializers.CharField(source='class_group.code', read_only=True)
    is_class_head = serializers.SerializerMethodField()

    class Meta:
        model = Announcement
        fields = ['id', 'class_group', 'class_code', 'created_by', 'created_by_name',
                  'is_class_head', 'title', 'content', 'created_at', 'updated_at']
        read_only_fields = ['class_group', 'created_by', 'created_at', 'updated_at']
    
    def get_is_class_head(self, obj):
        return obj.class_group.is_class_head(obj.created_by)


class PaymentTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentTransaction
        fields = ['id', 'reference', 'amount', 'currency', 'status',
                  'subscription_months', 'created_at', 'verified_at']
        read_only_fields = ['status', 'verified_at']


class ExamCountdownSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    class_code = serializers.CharField(source='class_group.code', read_only=True)
    days_remaining = serializers.IntegerField(read_only=True)

    class Meta:
        model = ExamCountdown
        fields = ['id', 'class_group', 'class_code', 'created_by', 'created_by_name',
                  'title', 'exam_date', 'exam_time', 'description', 'subject',
                  'days_remaining', 'created_at', 'updated_at']
        read_only_fields = ['class_group', 'created_by', 'created_at', 'updated_at']
