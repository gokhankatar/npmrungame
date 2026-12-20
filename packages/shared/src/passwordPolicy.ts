/** Yeni şifre kuralları: kayıt, sıfırlama ve şifre değiştirme. Giriş eski şifrelerle çalışmaya devam eder. */
export const PASSWORD_MIN = 8;

export const PASSWORD_RULES = ["length", "upper", "special", "common"] as const;
export type PasswordRule = (typeof PASSWORD_RULES)[number];

const COMMON = new Set([
  "password", "passw0rd", "p4ssword", "parola", "sifre", "şifre", "sifrem", "şifrem", "qwerty", "qwertyuiop",
  "asdfgh", "asdfghjkl", "abc", "abcd", "abcdef", "admin", "welcome", "hosgeldin", "letmein", "iloveyou", "seniseviyorum",
  "galatasaray", "fenerbahce", "besiktas", "trabzonspor", "turkiye", "istanbul", "ankara", "deneme", "test", "npmrungame",
]);

/** "Password123!" ve "Qwerty.1" gibi: süsü atılınca bilinen bir kelime ya da tek karakter tekrarı kalıyorsa */
function isCommon(pw: string) {
  const core = pw.toLocaleLowerCase("en").replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  return COMMON.has(core) || /^(.)\1*$/u.test(core);
}

export function passwordChecks(pw: string): Record<PasswordRule, boolean> {
  return {
    length: [...pw].length >= PASSWORD_MIN,
    upper: /\p{Lu}/u.test(pw),
    special: /[^\p{L}\p{N}\s]/u.test(pw),
    common: pw.length > 0 && !isCommon(pw),
  };
}

export const isStrongPassword = (pw: string) => Object.values(passwordChecks(pw)).every(Boolean);
