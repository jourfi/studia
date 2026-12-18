import { newId } from "@/lib/chats";
import { keepOriginal } from "@/lib/file-store";
import { loadKnowledge, saveKnowledge, ymd, type PlanEvent, type StudyNote, type Subject } from "@/lib/knowledge";

/* A demo folder of real handwritten course notes (maths: differential equations),
   added once per browser so Studia has something to work with from the start.
   The photos live in public/demo; their text was transcribed from them. */

const FLAG = "studia.demo.v1";
const FOLDER = "Maths · Équations différentielles";

const PAGES: { title: string; file: string; text: string }[] = [
  {
    title: "Équations différentielles linéaires du 1er ordre",
    file: "equations-differentielles-1-cours.jpg",
    text: `Les équations différentielles

I. Équation différentielle linéaire du premier ordre

1. Définition
Une équation différentielle du premier ordre est une équation de type :
    y' = a(x)·y + b(x)
où a et b sont des fonctions définies sur un intervalle ouvert I de ℝ.

2. Solution d'une équation différentielle du premier ordre  y' = a(x)·y + b(x)

• a constante et b = 0 :  y' = a·y
  Solution générale : y(x) = K·e^(a·x), où K ∈ ℝ

• a fonction et b = 0 :  y' = a(x)·y
  Solution générale : y(x) = K·e^(A(x)), où K ∈ ℝ et A est une primitive de a

• a et b deux fonctions :  y' = a(x)·y + b(x)
  Solution générale : y_G(x) = y_P(x) + K·e^(A(x))
  c'est-à-dire  y_G(x) = y_P(x) + y_H(x)
  (solution particulière + solution de l'équation homogène)

3. Solution vérifiant une condition initiale
Il existe une et une seule solution de l'équation y' = a(x)·y + b(x) sur un intervalle I satisfaisant à la condition y(x₀) = y₀.`,
  },
  {
    title: "Exemple : y' + 2y = 2 avec y(0) = 3",
    file: "equations-differentielles-2-exemple.jpg",
    text: `Exemple : trouver la solution de y' + 2y = 2 vérifiant y(0) = 3.

• Solution de l'équation homogène y_H(x)
  y' + 2y = 0  ⇒  y' = −2y  ⇒  ∫ dy/y = ∫ −2 dx
  ln y = −2x + c  ⇒  y_H = K·e^(−2x)

• Solution particulière y_P(x) (variation de la constante)
  y_H' = K'·e^(−2x) − 2K·e^(−2x)
  K'·e^(−2x) − 2K·e^(−2x) + 2K·e^(−2x) = 2
  K'·e^(−2x) = 2  ⇒  K' = 2e^(2x)  ⇒  K = ∫ 2e^(2x) dx = e^(2x)
  y_P = e^(2x)·e^(−2x) = 1

Donc : y_G = y_P + y_H  ⇒  y_G = K·e^(−2x) + 1

Condition initiale : y(0) = 3  ⇒  K·e⁰ + 1 = 3  ⇒  K + 1 = 3  ⇒  K = 2

Ainsi : y(x) = 2e^(−2x) + 1`,
  },
  {
    title: "Équation de Bernoulli",
    file: "equations-differentielles-3-bernoulli.jpg",
    text: `II. Équation de Bernoulli

1. Définition
On appelle équation de Bernoulli toute équation différentielle qui peut se mettre sous la forme :
    a(x)·y' + b(x)·y + c(x)·y^α = 0,   avec α ≠ 0 et α ≠ 1

2. Méthode de résolution
a(x)·y' + b(x)·y + c(x)·y^α = 0
y^α·( a(x)·y'·y^(−α) + b(x)·y^(1−α) + c(x) ) = 0
y^α = 0  ou  a(x)·y'·y^(−α) + b(x)·y^(1−α) + c(x) = 0

On pose : z = y^(1−α)  ⇔  z' = (1−α)·y^(−α)·y'
L'équation devient linéaire :
    a(x)/(1−α) · z' + b(x)·z + c(x) = 0   (*)

Exemple : y' − y = 2√y · e^(−x)
y' − y − 2y^(1/2)·e^(−x) = 0,   α = 1/2
y^(1/2)·( y'·y^(−1/2) − y^(1/2) − 2e^(−x) ) = 0  ⇒  y^(1/2) = 0  ou  y'·y^(−1/2) − y^(1/2) − 2e^(−x) = 0

On pose : z = y^(1−1/2) = y^(1/2)  ⇒  z' = ½·y'·y^(−1/2)
On remplace z' et z dans (*) :
    2z' − z = 2e^(−x)

Équation homogène : 2z' − z = 0  ⇒  2·dz/dx = z  ⇒  ∫ dz/z = ∫ ½ dx
ln|z| = ½x + c  ⇒  z_H = K·e^(x/2)`,
  },
];

/** Adds the demo content once per browser. Safe to call on every load. */
export async function seedDemo() {
  seedDemoCourse();
  await seedDemoNotes();
}

/** A Gen AI class in the calendar, today from 3 pm to 7 pm (the day the demo is added). */
function seedDemoCourse() {
  const flag = "studia.demo.genai.v1";
  try {
    if (localStorage.getItem(flag)) return;
    localStorage.setItem(flag, "1");
  } catch {
    return;
  }
  const k = loadKnowledge();
  const event: PlanEvent = {
    id: newId(),
    title: "Generative AI course",
    date: ymd(new Date()),
    time: "15:00",
    end: "19:00",
    kind: "class",
    subjectId: null,
  };
  saveKnowledge({ ...k, events: [...k.events, event] });
  window.dispatchEvent(new Event("studia:knowledge"));
}

async function seedDemoNotes() {
  try {
    if (localStorage.getItem(FLAG)) return;
    localStorage.setItem(FLAG, "1");
  } catch {
    return;
  }

  const k = loadKnowledge();
  if (k.subjects.some((s) => s.name === FOLDER)) return;

  const now = Date.now();
  const subject: Subject = { id: newId(), name: FOLDER, color: "#A06CD5", createdAt: now };
  // Newest first in the list, so the course reads in order: cours, exemple, Bernoulli.
  const notes: StudyNote[] = PAGES.map((p, i) => ({
    id: newId(),
    title: p.title,
    text: p.text,
    subjectId: subject.id,
    source: p.file,
    createdAt: now - i * 60_000,
    updatedAt: now - i * 60_000,
  }));

  saveKnowledge({ ...k, subjects: [...k.subjects, subject], notes: [...notes, ...k.notes] });
  window.dispatchEvent(new Event("studia:knowledge"));

  // Keep the photos too, so the notes and the voice buddy can show them.
  await Promise.all(
    notes.map(async (n, i) => {
      const res = await fetch(`/demo/${PAGES[i].file}`).catch(() => null);
      if (!res?.ok) return;
      const blob = await res.blob();
      await keepOriginal(n.id, new File([blob], PAGES[i].file, { type: blob.type || "image/jpeg" }));
    }),
  );
}
