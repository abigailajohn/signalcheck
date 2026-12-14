// Things the agent must never say. Checked on every piece of AI text shown to
// the founder. A hit sends the output back to the model once with the reason;
// if it persists, the offending sentence is removed.

const RULES: { re: RegExp; why: string }[] = [
  { re: /\b(?<!(?:un|in|not |been |yet |be ))validat(?:ed|es|ing|ion)\b/i, why: "claims the idea or demand is validated" },
  { re: /\bproduct[- ]market fit\b/i, why: "claims product-market fit" },
  { re: /\b(?:strong|clear|proven|confirmed|real) (?:market )?demand\b/i, why: "treats interest as demand" },
  { re: /\b(?:you|the founder|founders?|the team) should (?:build|pivot|pursue|abandon|launch|stop|proceed)\b/i, why: "recommends building, pivoting or abandoning" },
  { re: /\b(?:recommend|suggest)(?:s|ed)? (?:building|pivoting|pursuing|abandoning|launching)\b/i, why: "recommends building, pivoting or abandoning" },
  { re: /\bpivot(?:ing)? (?:to|away)\b/i, why: "recommends pivoting" },
  { re: /\b(?:will|would definitely) (?:pay|buy)\b/i, why: "presents a prediction of buying as fact" },
  { re: /\bproves? that\b/i, why: "presents an inference as established fact" },
];

export function violations(text: string): string[] {
  return RULES.filter((r) => r.re.test(text)).map((r) => r.why);
}

export function stripViolations(text: string): string {
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  return sentences
    .filter((s) => violations(s).length === 0)
    .join("")
    .trim();
}
