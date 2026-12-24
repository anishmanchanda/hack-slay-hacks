// Generates the benchmark instructions. Every sentence is made up from templates; none is a real prescription.
// The list was fixed before the full benchmark was run. `npm run testset` rewrites data/testset.json.
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const forms = ["Take one tablet", "Take 2 capsules", "Give 5 ml", "Take 250 mg", "Take 500 mcg", "Give one teaspoon", "Take half a tablet"];

const often = ["once a day", "twice a day", "three times a day", "every other day", "every 6 hours", "every 4 to 6 hours", "every 12 hours", "once a week", "every day", "twice a week", "4 times daily", "every 2 days"];
const when = ["before meals", "after meals", "with food", "without food", "on an empty stomach", "in the morning", "at bedtime", "30 minutes before food", "2 hours after food", "every night"];
const long = ["for 3 days", "for 5 days", "for 7 days", "for 10 days", "for 2 weeks", "for one month"];
const limits = [
  "Take no more than 4 tablets a day.", "Take no more than 8 tablets in 24 hours.", "Do not take more than 6 capsules in 24 hours.",
  "Do not take more than 3 doses in 24 hours.", "Wait at least 4 hours between doses.", "Wait at least 6 hours before the next dose.",
  "Take up to 3 tablets a day.", "Do not exceed 4 doses per day.", "Use at most 2 patches a week.", "Leave at least 8 hours between doses.",
  "Take at least 2 tablets a day.", "Give no more than 20 ml in 24 hours.",
];
const nots = [
  "Do not crush the tablet.", "Do not chew the capsule.", "Do not take this medicine with alcohol.", "Do not stop taking this medicine without asking your doctor.",
  "Never take two doses at the same time.", "Do not drive after taking this medicine.", "Do not take this medicine if you are pregnant.",
  "Do not take this medicine unless your doctor tells you to.", "You should not take this medicine with milk.", "Do not swallow the tablet whole.",
  "Do not use this cream on broken skin.", "Do not give this medicine to children under 12 years.",
];
const sites = [
  "Put 1 drop in the left eye twice a day.", "Put 2 drops in the right eye every 4 hours.", "Put 3 drops in the left ear at bedtime.",
  "Put one drop in both eyes in the morning.", "Put 2 drops in the right ear three times a day.", "Use 1 spray in each nostril once a day.",
  "Put one tablet under the tongue.", "Put 1 drop in both ears every night.", "Apply one patch to the left arm once a week.",
];
const doses = [
  "Take 1 to 2 tablets every 6 hours.", "Give 2.5 ml twice a day.", "Give one tablespoon after meals.", "Give half a teaspoon at bedtime.",
  "Take 1000 mg every 8 hours.", "Take 100 mcg in the morning.", "Take 5 mg once a day.", "Inhale 2 puffs every 4 hours.", "Inject 10 units before meals.",
  "Take two tablets now, then one tablet every 6 hours.",
];

export function buildTestset(): string[] {
  const out: string[] = [];
  often.forEach((o, i) => { for (const k of [0, 3]) out.push(`${forms[(i + k) % forms.length]} ${o}.`); });
  when.forEach((w, i) => { for (const k of [1, 4]) out.push(`${forms[(i + k) % forms.length]} ${w}.`); });
  long.forEach((l, i) => { for (const k of [0, 5]) out.push(`${forms[(i + k) % forms.length]} ${often[(i * 5 + k) % often.length]} ${l}.`); });
  often.forEach((o, i) => out.push(`${forms[(i + 5) % forms.length]} ${o} ${when[(i * 3 + 1) % 5]}.`));
  return [...new Set([...out, ...limits, ...nots, ...sites, ...doses])];
}

/** The way labels and prescriptions are often written. A separate set, so the first one stays as it was frozen. */
export const LABELS = [
  "Take 1 tab BID.", "Take 1 tab TID.", "Take 2 tabs QID.", "Take 1 tab QD.", "Take 1 tab QOD.", "Take 1 cap qHS.", "Take 1 tab QAM.",
  "Take 1 tab q4h.", "Take 2 caps q8h with food.", "Take 1 tab q6h prn.", "Take 1-2 tabs PO q4-6h prn.", "Take 1 tab PO TID x 7 days.",
  "Take 500 mg b.i.d. for 10 days.", "Give 5 ml TDS pc.", "Take 1 tab BD ac.", "Give 1 tsp q6h.", "Instil 1 gtt in left eye QID.",
  "Take 1 tab BID prn.", "Take 1 tablet every 6 hours as needed.", "Take 1 tablet by mouth twice daily.", "Maximum 8 tablets in 24 hours.",
  "Max 4 doses in 24 hours.", "Take 1 tab daily, max 2 tabs per day.", "Avoid alcohol.", "Avoid grapefruit juice.", "Avoid driving.",
];

/**
 * Warnings, conditions and handling. The back-translation check was adjusted once after reading the results for this set.
 * Some parts have no rule on purpose, as in real leaflets.
 */
export const WARNINGS = [
  "Stop taking this medicine if you get a rash.",
  "Stop using this cream if your skin starts bleeding.",
  "Call your doctor if you have chest pain.",
  "Call your doctor if the fever lasts more than 3 days.",
  "Do not take this medicine if you have kidney disease.",
  "Do not take this medicine if you have liver disease.",
  "Do not take this medicine if you are allergic to penicillin.",
  "Tell your doctor if you are pregnant.",
  "Tell your doctor if you are breastfeeding.",
  "Do not take this medicine if you have asthma.",
  "Do not give aspirin to children under 16 years.",
  "Do not drink alcohol while taking this medicine.",
  "This medicine may cause drowsiness.",
  "This medicine may cause dizziness.",
  "Do not drive if you feel dizzy.",
  "Take all of the tablets, even if you feel better.",
  "Shake the bottle well before use.",
  "Do not take ibuprofen if you are pregnant.",
  "If you miss a dose, skip it and take the next dose at the usual time.",
  "Do not take two doses if you miss a dose.",
  "Keep out of the reach of children.",
  "Store in the refrigerator.",
  "Swallow the tablet whole.",
  "Stop taking this medicine and call your doctor if you have stomach pain.",
  "Get medical help right away if you have trouble breathing.",
  "Take this medicine until it is finished.",
];

/**
 * Kept back to measure the back-translation check. Written after the last change to its rules, and translated only then.
 * If the rules change because of these results, this set stops being a fair test and needs replacing.
 */
export const UNSEEN = [
  "Take one tablet every 6 hours while the pain lasts.",
  "Take 2 capsules at the start of each meal.",
  "Use one eye drop in each eye before you go to sleep.",
  "Swallow the tablets with cold water only.",
  "Take 250 mg three times a day until you finish the box.",
  "Do not take the tablets if they have changed colour.",
  "Give the child half a teaspoon twice a day.",
  "Put the cream on dry skin after your shower.",
  "Take the first tablet tonight and the second tomorrow morning.",
  "You must finish the treatment, even if the itching stops.",
  "Take 1 tablet before a long flight.",
  "Do not take ibuprofen and aspirin together.",
  "Hold your breath for 10 seconds after each puff.",
  "Take 4 tablets a day, spread evenly through the day.",
  "If you take too many tablets, go to the hospital at once.",
  "Do not use this cream on children.",
  "Your skin may burn easily in the sun.",
  "Press the patch down firmly for 30 seconds.",
  "Take one tablet twice a week, on Tuesday and Saturday.",
  "Skip breakfast on the morning of the test.",
  "Clean the inhaler once a week with warm water.",
  "Take 5 ml when you wake up and 10 ml before bed.",
  "Do not take this medicine for longer than 3 months.",
  "Ask the pharmacist which painkillers are safe for you.",
  "Take one capsule for every 10 kg of body weight.",
  "Do not eat grapefruit until you have finished the tablets.",
  "Take the white tablet in the morning and the red tablet at night.",
  "Mix 2 spoonfuls of powder into a glass of juice.",
  "Give the medicine slowly into the side of the mouth.",
  "Test your urine twice a day.",
  "Take the tablets every day for the rest of your life.",
  "Apply the gel only to spots, not to the whole face.",
  "Do not have more than two alcoholic drinks a day.",
  "Use a new needle for every injection.",
  "Raise the dose by 5 mg each week.",
  "Take your heart medicine at the usual time on the day of the operation.",
  "Lie down for 10 minutes after you use the ear drops.",
  "Do not take two different cold medicines at once.",
  "Stop breastfeeding for 24 hours after the dose.",
  "Take 1 tablet after each loose stool, up to 8 a day.",
  "Keep this medicine away from heat and light.",
  "See your doctor again in two weeks.",
  "The effect starts after about an hour.",
  "Chew two tablets when you have heartburn.",
  "Do not give this syrup to a child who is asleep.",
];

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const list = buildTestset();
  writeFileSync(new URL("../data/testset.json", import.meta.url), JSON.stringify(list, null, 1) + "\n");
  writeFileSync(new URL("../data/labels.json", import.meta.url), JSON.stringify(LABELS, null, 1) + "\n");
  writeFileSync(new URL("../data/warnings.json", import.meta.url), JSON.stringify(WARNINGS, null, 1) + "\n");
  writeFileSync(new URL("../data/unseen.json", import.meta.url), JSON.stringify(UNSEEN, null, 1) + "\n");
  console.log(`${list.length} instructions, ${WARNINGS.length} warnings, ${UNSEEN.length} unseen and ${LABELS.length} in label style`);
}
