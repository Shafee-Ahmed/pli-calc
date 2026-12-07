/* ======================================================================
 *  policyRules.js
 *  ----------------------------------------------------------------------
 *  EVERY business rule for the calculator lives in this file.
 *  The UI never hardcodes a rate, a duration or a limit, so when you get
 *  the real PLI rules you only edit this file.
 *
 *  Anything marked TODO is a placeholder, NOT an official figure.
 * ====================================================================== */

/* ---------- 1. Eligibility limits ------------------------------------- */

// From the legacy rate table: ages 19 to 55 have rates.
export const AGE_LIMITS = { min: 19, max: 55 };

// The legacy calculator accepts policy amounts from Tk 1.
export const SUM_ASSURED = { min: 1, max: 5000000, step: 1 };

/* ---------- 2. How age is calculated ---------------------------------- */
// Currently: age at nearest birthday (6+ months past last birthday rounds up).
// Reverse-engineered from the legacy tool (DOB 08/04/2002 on 05/12/2026 -> 25).
// If PLI uses "age last birthday" or something else, change it here.
export function calcAge(dob, on) {
    let y = on.getFullYear() - dob.getFullYear();
    let m = on.getMonth() - dob.getMonth();
    if (on.getDate() < dob.getDate()) m--;
    if (m < 0) {
        y--;
        m += 12;
    }
    return m >= 6 ? y + 1 : y;
}

/* ---------- 3. Premium table (REAL DATA) -------------------------------- */
/*
 *  Extracted from the legacy app's rmatrix.DBF (cross-checked against mra_lt.DBF
 *  and mra_end.DBF, which agree).
 *
 *  PREMIUM_PER_1000[age][term] = MONTHLY premium per Tk 1,000 of sum assured.
 *
 *  Duration is fixed by age, exactly as in the legacy data: a term only exists
 *  for an age if it has a rate here (in the data that means age + term <= 60
 *  and maturity age >= 35).  An age with no entry for a term = not offered.
 */
export const PREMIUM_PER_1000 = {
    19: { 20: 4.10, 25: 3.25, 30: 2.70, 35: 2.30, 40: 2.05 },
    20: { 15: 5.60, 20: 4.10, 25: 3.25, 30: 2.70, 35: 2.30, 40: 2.05 },
    21: { 15: 5.60, 20: 4.15, 25: 3.30, 30: 2.75, 35: 2.40 },
    22: { 15: 5.60, 20: 4.15, 25: 3.30, 30: 2.75, 35: 2.40 },
    23: { 15: 5.60, 20: 4.15, 25: 3.30, 30: 2.75, 35: 2.40 },
    24: { 15: 5.60, 20: 4.15, 25: 3.30, 30: 2.75, 35: 2.40 },
    25: { 10: 8.55, 15: 5.60, 20: 4.15, 25: 3.30, 30: 2.75, 35: 2.40 },
    26: { 10: 8.60, 15: 5.65, 20: 4.20, 25: 3.40, 30: 2.85 },
    27: { 10: 8.60, 15: 5.65, 20: 4.20, 25: 3.40, 30: 2.85 },
    28: { 10: 8.60, 15: 5.65, 20: 4.20, 25: 3.40, 30: 2.85 },
    29: { 10: 8.60, 15: 5.65, 20: 4.20, 25: 3.40, 30: 2.85 },
    30: { 5: 17.50, 10: 8.60, 15: 5.65, 20: 4.20, 25: 3.40, 30: 2.85 },
    31: { 5: 17.50, 10: 8.65, 15: 5.75, 20: 4.30, 25: 3.50 },
    32: { 5: 17.50, 10: 8.65, 15: 5.75, 20: 4.30, 25: 3.50 },
    33: { 5: 17.50, 10: 8.65, 15: 5.75, 20: 4.30, 25: 3.50 },
    34: { 5: 17.50, 10: 8.65, 15: 5.75, 20: 4.30, 25: 3.50 },
    35: { 5: 17.50, 10: 8.65, 15: 5.75, 20: 4.30, 25: 3.50 },
    36: { 5: 17.60, 10: 8.75, 15: 5.85, 20: 4.45 },
    37: { 5: 17.60, 10: 8.75, 15: 5.85, 20: 4.45 },
    38: { 5: 17.60, 10: 8.75, 15: 5.85, 20: 4.45 },
    39: { 5: 17.60, 10: 8.75, 15: 5.85, 20: 4.45 },
    40: { 5: 17.60, 10: 8.75, 15: 5.85, 20: 4.45 },
    41: { 5: 17.70, 10: 8.85, 15: 6.00 },
    42: { 5: 17.70, 10: 8.85, 15: 6.00 },
    43: { 5: 17.70, 10: 8.85, 15: 6.00 },
    44: { 5: 17.70, 10: 8.85, 15: 6.00 },
    45: { 5: 17.70, 10: 8.85, 15: 6.00 },
    46: { 5: 17.90, 10: 9.10 },
    47: { 5: 17.90, 10: 9.10 },
    48: { 5: 17.90, 10: 9.10 },
    49: { 5: 17.90, 10: 9.10 },
    50: { 5: 17.90, 10: 9.10 },
    51: { 5: 18.20 },
    52: { 5: 18.20 },
    53: { 5: 18.20 },
    54: { 5: 18.20 },
    55: { 5: 18.20 },
};

/* ---------- 3b. Maturity bonus (NOT in the database files) --------------- */
/*
 *  The legacy DBF files contain no bonus data, so this lives in the .exe code.
 *  Only ONE data point is known (from the legacy screenshot):
 *      10 years, Tk 5,00,000  ->  Tk 6,65,000 at maturity  =>  330 per 1,000
 *  It is only verified at age 25.  Terms not listed here show NO maturity value
 *  in the UI (instead of guessing).  Add them as you confirm them:
 *      15: 0, 20: 0, ...
 */
export const BONUS_PER_1000 = {
    10: 330,
};

export const getAllowedDurations = (age) =>
    Object.keys(PREMIUM_PER_1000[age] ?? {})
        .map(Number)
        .sort((a, b) => a - b);

export const getPolicyTerms = (age, duration) => {
    const premiumPer1000 = PREMIUM_PER_1000[age]?.[duration];
    if (premiumPer1000 == null) return null;
    return { premiumPer1000, bonusPer1000: BONUS_PER_1000[duration] ?? null };
};

/* ---------- 4. Payment frequencies & rebate --------------------------- */

// Structure only; no business rule here.
export const FREQUENCIES = [
    { key: "monthly", label: "Monthly", perYear: 12, months: 1 },
    { key: "quarterly", label: "Quarterly", perYear: 4, months: 3 },
    { key: "half", label: "Half-yearly", perYear: 2, months: 6 },
    { key: "yearly", label: "Yearly", perYear: 1, months: 12 },
];

// Rebate per Tk 1,000 of sum assured, per installment.
// Legacy examples: quarterly 60 per 5,00,000 -> 0.12, yearly 1,000 -> 2,
// half-yearly 1,000 total on 1,00,000 over 10 years -> 0.5 per installment.
// Also only verified at age 25 / 10 years: check whether rebate varies with age or term.
// If rebate depends on age or duration, use the age/duration arguments below.
const REBATE_PER_1000 = {
    monthly: 0,
    quarterly: 0.12,
    half: 0.5,
    yearly: 2,
};

// eslint-disable-next-line no-unused-vars
export const getRebatePer1000 = (freqKey, age, duration) => REBATE_PER_1000[freqKey] ?? 0;

/* ---------- 5. Preview banner ----------------------------------------- */
// Premium rates are real (from the legacy database); bonus and rebate are only
// partly confirmed. Set to false once everything is verified.
export const SHOW_PREVIEW_NOTICE = true;