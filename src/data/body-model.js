// ============================================================================
//  BODY FORMULAS  -  height + weight + body type + gender  ->  every measurement
//
//  Starting point: average adult measurements from the 2012 US Army survey (ANSUR II).
//  Confirmed in published summaries: men's chest 105.9 cm and waist 94.1 cm, hips about 102 cm.
//  The other rows are close approximations, tuned so that a normal adult lands on
//  waist / height 0.45-0.50 and waist / hips about 0.85-0.9 (men) or 0.8 (women).
//
//  Every girth follows one rule:
//     girth = AVERAGE x (height / average height) x (BMI / average BMI) ^ GROWTH x TYPE
//  GROWTH says how fast an area grows with weight. The waist is the highest, so weight shows on the belly first.
//  Change any number here: the 3D model, the fit feedback and the sizes all follow.
// ============================================================================
export const AVERAGE = {
  male:   { height: 175.6, bmi: 27.7, chest: 105.9, waist: 94.1, hips: 102, thigh: 62, calf: 39, arm: 34 },
  female: { height: 162.8, bmi: 25.6, chest: 95,    waist: 84,   hips: 102, thigh: 61, calf: 37, arm: 30.5 },
};
export const GROWTH = { chest: 0.6, waist: 0.82, hips: 0.5, thigh: 0.55, calf: 0.4, arm: 0.6 };

// Same height and weight, different build. 1 = the regular body.
export const TYPE = {
  male: {
    slim:     { chest: 0.91,  waist: 0.91, hips: 0.94,  thigh: 0.89, calf: 0.92, arm: 0.81, shoulder: 0.93,  muscle: 0 },
    regular:  { chest: 1,     waist: 0.98, hips: 1,     thigh: 1,    calf: 1,    arm: 1,    shoulder: 1,     muscle: 0.4 },
    muscular: { chest: 1.11,  waist: 0.91, hips: 0.985, thigh: 1.09, calf: 1.08, arm: 1.26, shoulder: 1.08,  muscle: 1 },
  },
  female: {
    slim:     { chest: 0.92,  waist: 0.91,  hips: 0.92,  thigh: 0.87, calf: 0.91, arm: 0.81, shoulder: 0.93,  muscle: 0 },
    regular:  { chest: 1,     waist: 0.98,  hips: 1,     thigh: 1,    calf: 1,    arm: 1,    shoulder: 1,     muscle: 0.2 },
    muscular: { chest: 1.065, waist: 0.92, hips: 0.985, thigh: 1.09, calf: 1.08, arm: 1.23, shoulder: 1.085, muscle: 0.9 },
  },
};
// Shoulder width (seam to seam) is mostly bone, so it follows height and only a little weight.
export const SHOULDER = { male: 0.26, female: 0.236, growth: 0.12 };
// Belly: none up to the first BMI, full at the second.
export const BELLY_BMI = { male: [23, 38], female: [24, 40] };

export const BODY_TYPES = [
  { id: 'slim', name: 'Slim', note: 'Narrow and lean' },
  { id: 'regular', name: 'Regular', note: 'Fit, trains a little' },
  { id: 'muscular', name: 'Muscular', note: 'Athletic, broad shoulders' },
];
export const BODY_LIMITS = { height: [145, 205], weight: [40, 140] };
export const DEFAULT_BODY = { male: { height: 175, weight: 70, type: 'regular' }, female: { height: 163, weight: 58, type: 'regular' } };

const round = (x) => +x.toFixed(1), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function measure(sex, { height, weight, type }) {
  const avg = AVERAGE[sex], t = TYPE[sex][type], bmi = clamp(weight / (height / 100) ** 2, 14, 50), fat = bmi / avg.bmi, out = { height, weight, type };
  for (const k in GROWTH) out[k] = round(avg[k] * (height / avg.height) * fat ** GROWTH[k] * t[k]);
  out.shoulder = round(height * SHOULDER[sex] * (bmi / 22.5) ** SHOULDER.growth * t.shoulder);
  const [lo, hi] = BELLY_BMI[sex];
  return { ...out, muscle: t.muscle, belly: clamp((bmi - lo) / (hi - lo), 0, 1) * (type === 'muscular' ? 0.5 : 1) };
}
