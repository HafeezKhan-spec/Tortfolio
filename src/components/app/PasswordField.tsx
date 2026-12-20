// Password input with Show / Copy and, for Super Admin-assigned temporary passwords, Generate.
// Generated passwords come from the browser's cryptographic RNG and are sent once to the server,
// which stores only a salted hash.
import { Check, Copy, Eye, EyeOff, Wand2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const LOWER = "abcdefghijkmnpqrstuvwxyz", UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ", DIGITS = "23456789", SYMBOLS = "!@#$%*-_+=?";
const pick = (set: string, n: number) => { const r = new Uint32Array(n); crypto.getRandomValues(r); return [...r].map((x) => set[x % set.length]).join(""); };

/** A 16-character password with upper and lower case letters, digits and symbols (no look-alike characters). */
export function generatePassword(length = 16) {
  const all = LOWER + UPPER + DIGITS + SYMBOLS;
  const chars = [...pick(LOWER, 1), ...pick(UPPER, 1), ...pick(DIGITS, 2), ...pick(SYMBOLS, 1), ...pick(all, length - 5)];
  const r = new Uint32Array(chars.length); crypto.getRandomValues(r);
  for (let i = chars.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}

export function PasswordField({ value, onChange, onGenerate, autoComplete = "new-password", id, placeholder }: {
  value: string; onChange: (v: string) => void; onGenerate?: (pw: string) => void; autoComplete?: string; id?: string; placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    if (!value) return;
    void navigator.clipboard.writeText(value).then(() => { setCopied(true); toast.success("Password copied"); setTimeout(() => setCopied(false), 1500); }, () => toast.error("Could not copy. Select the password and copy it manually."));
  };
  return (
    <div className="flex gap-1.5">
      <div className="relative flex-1">
        <Input id={id} type={show ? "text" : "password"} autoComplete={autoComplete} spellCheck={false} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className="pr-9 font-mono" />
        <button type="button" aria-label={show ? "Hide password" : "Show password"} title={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
      </div>
      <Button type="button" variant="outline" size="icon" aria-label="Copy password" title="Copy password" disabled={!value} onClick={copy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
      {onGenerate && <Button type="button" variant="outline" aria-label="Generate password" title="Generate a strong temporary password" onClick={() => { const pw = generatePassword(); onGenerate(pw); setShow(true); }}><Wand2 className="mr-1 h-4 w-4" />Generate</Button>}
    </div>
  );
}
