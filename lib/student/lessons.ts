// Short, narrowly scoped revision notes. A different intent goes to search.
// The student and the model cannot supply URLs or alter these explanations.
import type { Format } from "./tutor";
type Lesson = {
  topic: RegExp;
  focus: RegExp;
  vocabulary: string;
  secondSource?: { id: string; title: string; url: string; year: string };
  title: string;
  url: string;
  point: string;
  detail: string;
  recall: string;
};
const books = "https://www.ncbi.nlm.nih.gov/books/";
const pmc = "https://pmc.ncbi.nlm.nih.gov/articles/";
const lessons: Lesson[] = [
  {
    vocabulary:
      "appendicitis inflamed appendix acute symptoms symptom presentation present presents clinical features pain signs location where start move usually begin",
    topic: /\b(appendicitis|inflamed appendix)\b/,
    focus: /symptom|presentation|present\b|features|pain|signs/,
    title: "MedlinePlus · Appendicitis",
    url: "https://medlineplus.gov/ency/article/000256.htm",
    point:
      "Pain often starts near the navel and moves to the right lower abdomen. Loss of appetite, nausea, vomiting and a low fever can accompany it.",
    detail:
      "The location and sequence vary. Atypical pain does not rule out appendicitis.",
    recall: "Where does the pain typically start, and where might it move?",
  },
  {
    vocabulary:
      "concentrate concentrates concentrating concentration urine urinary kidney kidneys renal adh vasopressin role physiology",
    topic: /\b(kidney|kidneys|renal|adh|vasopressin)\b/,
    focus:
      /concentrat\w* (?:the )?urine|urine concentration|urinary concentration/,
    title: "The physiology of urinary concentration",
    url: pmc + "PMC2709207/",
    point:
      "The kidney concentrates urine by drawing water out of the collecting ducts into the more concentrated renal medulla.",
    detail:
      "Salt transport in the thick ascending limb helps build this gradient. Vasopressin (ADH) increases the number of aquaporin-2 water channels at the collecting duct surface, so more water can leave the tubule.",
    recall:
      "What creates the gradient, and what makes the collecting duct permeable to water?",
  },
  {
    vocabulary:
      "median nerve supply supplied supplies innervation innervate innervates distribution function muscles sensory motor hand forearm",
    topic: /\bmedian nerve\b/,
    focus: /suppl|innervat|distribution|function/,
    title: "StatPearls · Median nerve anatomy",
    url: books + "NBK448084/",
    point:
      "The median nerve supplies most forearm flexors and carries sensation from the palmar side of the thumb, index and middle fingers, plus the radial half of the ring finger.",
    detail:
      "The main forearm flexor exceptions are flexor carpi ulnaris and the ulnar half of flexor digitorum profundus. In the hand, median branches supply most thenar muscles and the first two lumbricals.",
    recall:
      "Name the two exceptions to median nerve supply in the forearm flexor compartment.",
  },
  {
    vocabulary:
      "beta β blockers blocker mechanism work action heart rate affect lower slow pharmacology",
    topic: /\b(?:beta|β)[ -]?blockers?\b/,
    focus: /mechanism|how .*work|action|heart rate/,
    title: "StatPearls · Beta blockers",
    url: books + "NBK532906/",
    point:
      "Beta blockers reduce the effect of adrenaline and noradrenaline at beta receptors. Blocking cardiac beta-1 receptors slows the heart and reduces the force of contraction.",
    detail:
      "Beta-1 blockade in the kidney also reduces renin release. Some beta blockers act on beta-2 receptors as well.",
    recall:
      "Which two effects would you expect in the heart after beta-1 blockade?",
  },
  {
    vocabulary:
      "iron deficiency thalassaemia thalassemia anaemia anemia trait red cells microcytic",
    topic: /\biron deficiency\b/,
    focus: /thalass(?:ae|e)mia/,
    secondSource: {
      id: "iron",
      title: "Merck Manual · Iron deficiency anaemia",
      year: "",
      url: "https://www.merckmanuals.com/professional/hematology/anemias-caused-by-deficient-erythropoiesis/iron-deficiency-anemia",
    },
    title: "Merck Manual · Thalassaemias",
    url: "https://www.merckmanuals.com/professional/hematology-and-oncology/anemias-caused-by-hemolysis/thalassemias",
    point:
      "Both can produce small red cells. Iron deficiency limits the iron available for haemoglobin synthesis. In thalassaemia, an inherited change reduces production of one or more globin chains.",
    detail:
      "In thalassaemia trait the red cell count may be relatively high despite microcytosis. A low mean cell volume alone cannot distinguish the two.",
    recall:
      "Which part of haemoglobin synthesis is affected in each condition?",
  },
  {
    vocabulary:
      "jaundice newborn newborns neonatal neonates physiologic physiological occur develop develops cause causes babies",
    topic: /\bjaundice\b/,
    focus: /newborn|neonat|physiolog/,
    title: "StatPearls · Neonatal jaundice",
    url: books + "NBK532930/",
    point:
      "In physiological neonatal jaundice, bilirubin production temporarily exceeds the liver’s ability to process it.",
    detail:
      "Newborns break down red cells rapidly, while the liver is still developing its ability to conjugate bilirubin. Unconjugated bilirubin builds up. Jaundice in the first 24 hours needs urgent assessment.",
    recall: "Why do both red cell turnover and liver maturity matter?",
  },
  {
    vocabulary:
      "pre eclampsia preeclampsia placenta placental spiral arteries artery affect affects role change pathophysiology",
    topic: /\bpre[ -]?eclampsia\b/,
    focus: /placent|spiral arter/,
    title: "The placenta in preeclampsia",
    url: pmc + "PMC3381433/",
    point:
      "In many cases of pre-eclampsia, maternal spiral arteries do not remodel fully. This can disturb blood delivery to the placenta.",
    detail:
      "Normally these vessels widen and lose much of their ability to constrict. Incomplete remodelling can expose the placenta to uneven perfusion and oxidative stress.",
    recall: "What normally happens to the spiral arteries in pregnancy?",
  },
  {
    vocabulary:
      "small large bowel intestinal obstruction presentation symptoms features clinical distinguish presentation",
    topic: /\b(?:bowel|intestinal) obstruction\b/,
    focus: /small.*large|large.*small/,
    title: "MSD Manual · Intestinal obstruction",
    url: "https://www.msdmanuals.com/professional/gastrointestinal-disorders/acute-abdomen-and-surgical-gastroenterology/intestinal-obstruction",
    point:
      "Vomiting tends to occur earlier in small bowel obstruction. Large bowel obstruction often develops more gradually, with increasing abdominal distension and constipation.",
    detail:
      "Small bowel obstruction often causes colicky central abdominal pain. With a large bowel obstruction, vomiting may be late or absent. Symptoms alone cannot reliably locate the obstruction.",
    recall: "Which pattern makes a more distal obstruction more likely?",
  },
  {
    vocabulary:
      "asthma copd chronic obstructive pulmonary disease clinical symptoms history features distinguish",
    topic: /\basthma\b/,
    focus: /\bcopd\b|chronic obstructive pulmonary disease/,
    title: "NICE · Distinguishing COPD from asthma",
    url: "https://www.nice.org.uk/guidance/ng115/chapter/recommendations",
    point:
      "Asthma symptoms often vary considerably over time. COPD more often causes persistent breathlessness that gradually worsens.",
    detail:
      "Night-time symptoms and marked day-to-day changes favour asthma. A long smoking history and chronic productive cough favour COPD. These are clues, and assessment includes objective lung function testing.",
    recall:
      "Which history suggests variable rather than persistent airflow limitation?",
  },
  {
    vocabulary:
      "heart failure examination physical clinical signs findings suggest congestion",
    topic: /\bheart failure\b/,
    focus: /examination|physical signs|clinical signs|signs of/,
    title: "MSD Manual · Acute heart failure",
    url: "https://www.msdmanuals.com/professional/cardiovascular-disorders/heart-failure/acute-heart-failure",
    point:
      "Findings that suggest congestion include basal lung crackles, a raised jugular venous pressure and peripheral oedema.",
    detail:
      "Crackles can reflect fluid in the lungs. Distended jugular veins suggest raised right atrial pressure. These findings need to be interpreted together with the history and investigations.",
    recall: "Which finding reflects raised right atrial pressure?",
  },
  {
    vocabulary:
      "insulin blood glucose uptake sugar affect affects lower lowers action",
    topic: /\binsulin\b/,
    focus: /blood glucose|glucose uptake|blood sugar/,
    title: "NCBI Bookshelf · The endocrine pancreas",
    url: books + "NBK30/",
    point:
      "Insulin lowers blood glucose by increasing glucose uptake in muscle and fat and reducing glucose output from the liver.",
    detail:
      "Muscle can store the glucose as glycogen. Insulin also suppresses the breakdown of stored fuels.",
    recall: "How do the effects on muscle and liver complement each other?",
  },
  {
    vocabulary:
      "malaria confirm confirmed diagnosed diagnose diagnosis test tests testing diagnostic",
    topic: /\bmalaria\b/,
    focus: /diagnos|confirm|test/,
    title: "WHO · Malaria diagnosis",
    url: "https://www.who.int/teams/global-malaria-programme/case-management/diagnosis",
    point:
      "Malaria is confirmed by testing for parasites using blood microscopy or a malaria rapid diagnostic test.",
    detail:
      "Fever alone is not specific to malaria. Microscopy looks for parasites in blood, while rapid tests detect parasite antigens.",
    recall: "What does each test detect?",
  },
  {
    vocabulary:
      "dka diabetic ketoacidosis mechanism pathophysiology metabolic acidosis ketones develop cause causes occur lead",
    topic: /\b(?:dka|diabetic ketoacidosis)\b/,
    focus:
      /mechanism|pathophysiology|\bacidosis\b|ketones|^diabetic ketoacidosis\??$|^dka\??$/,
    title: "Endotext · Hyperglycaemic crises",
    url: books + "NBK279052/",
    point:
      "In diabetic ketoacidosis, insufficient insulin and increased counter-regulatory hormones promote fat breakdown. The liver converts released fatty acids into ketone bodies.",
    detail:
      "Accumulation of ketoacids produces metabolic acidosis. Increased hepatic glucose output and impaired peripheral glucose uptake also contribute to hyperglycaemia.",
    recall: "Trace the steps from insulin deficiency to acidosis.",
  },
  {
    vocabulary: "positive negative symptoms signs schizophrenia examples",
    topic: /\bschizophrenia\b/,
    focus: /positive.*negative|negative.*positive/,
    title: "National Institute of Mental Health · Schizophrenia",
    url: "https://www.nimh.nih.gov/health/statistics/schizophrenia",
    point:
      "Positive symptoms are added experiences such as hallucinations or delusions. Negative symptoms are reductions in normal functions such as motivation and emotional expression.",
    detail:
      "Hearing a voice that others cannot hear illustrates a positive symptom. Reduced motivation to start tasks illustrates a negative symptom.",
    recall: "Is reduced emotional expression a positive or negative symptom?",
  },
];
export function revisionNote(q: string, format: Format) {
  const text = q.toLowerCase().replace(/\s+/g, " ").trim();
  // Restrict notes to basic revision. Never substitute them for clinical decisions or complicated cases.
  if (text.length > 125 || /[^a-zβ ?.,'’\-]/.test(text)) return null;
  const candidates = lessons.filter(
    (l) => l.topic.test(text) && l.focus.test(text),
  );
  if (candidates.length !== 1) return null;
  const note = candidates[0];
  const allowed = new Set(
    (
      "a an the of to or for at in on is does do can are by with has from it how what why which from distinguishes please describe explain compare distinguish contrast differ different differences difference between versus vs and typical common most main key briefly me tell about give " +
      note.vocabulary
    ).split(" "),
  );
  if (text.match(/[a-zβ]+/g)?.some((w) => !allowed.has(w))) return null;
  const sources = [
    {
      id: "note-" + lessons.indexOf(note),
      title: note.title,
      url: note.url,
      year: "",
    },
  ];
  if (note.secondSource) sources.push(note.secondSource);
  const refs = sources.length === 2 ? "[1][2]" : "[1]";
  return {
    kind: "note" as const,
    format,
    answer:
      note.point +
      " " +
      refs +
      (format === "brief" ? "" : "\n\n" + note.detail + " [1]"),
    sources,
    recall: note.recall,
  };
}
