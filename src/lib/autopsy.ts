import { z } from "zod";
import { err, ok, type Result } from "./result";

const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => s.trim().length > 0, "must not be blank");

/** YYYY-MM-DD that is a real calendar date, or the literal "unknown". */
const deathDate = z.string().refine((s) => {
  if (s === "unknown") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, 'must be "YYYY-MM-DD" or "unknown"');

export const autopsySchema = z.object({
  causeOfDeath: text(600),
  timeOfDeath: z.object({ date: deathDate, reason: text(300) }),
  whatItWasMeantToDo: text(500),
  /** One item is allowed so a complete project can say nothing is broken without inventing a second problem. */
  whatBrokeIt: z.array(text(160)).min(1).max(5),
  resurrectionSteps: z
    .array(text(200).refine((s) => /^\p{L}/u.test(s), "must start with a verb"))
    .min(3)
    .max(6),
  /** `repo` is the model's guess at the GitHub repository. Séance checks it before showing anything. */
  modernAlternatives: z
    .array(z.object({ name: text(80), oneLiner: text(160), repo: z.string().max(201).optional() }))
    .max(3),
  confidence: z.enum(["high", "medium", "low"]),
  evidence: z.array(text(200)).min(1).max(10),
});

export type Autopsy = z.infer<typeof autopsySchema>;

/** Remove one Markdown code fence around the whole reply, such as ```json ... ```. */
export function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```[A-Za-z0-9_-]*[ \t]*\r?\n?([\s\S]*?)\r?\n?[ \t]*```$/.exec(trimmed);
  return (fenced?.[1] ?? trimmed).trim();
}

const MAX_ERROR_TEXT = 1500;

/** Parse model output. On failure, the error is a short description to send back to the model. */
export function parseAutopsyText(raw: string): Result<Autopsy, string> {
  const body = stripCodeFences(raw);
  if (body.length === 0) return err("The reply was empty. Return the JSON object.");

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    return err(`The reply was not valid JSON: ${e.message}`.slice(0, MAX_ERROR_TEXT));
  }

  const parsed = autopsySchema.safeParse(json);
  if (parsed.success) return ok(parsed.data);

  const issues = parsed.error.issues.map((i) => `- ${i.path.length ? i.path.join(".") : "(root)"}: ${i.message}`);
  return err(`The JSON did not match the schema:\n${issues.join("\n")}`.slice(0, MAX_ERROR_TEXT));
}
