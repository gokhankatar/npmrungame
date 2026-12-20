/** Oturum sahibinin tarayıcıya giden bilgisi */
export type SessionUser = {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  /** "password" ve / veya "google.com" */
  providers: string[];
  createdAtMs: number;
  lastLoginAtMs: number | null;
};

export type SessionGrant = { accessToken: string; expiresAtMs: number; sid: string; user: SessionUser };

/** Hesap sayfasındaki "Giriş yapılan cihazlar" */
export type DeviceRow = { id: string; userAgent: string; client: string; createdAtMs: number; lastSeenAtMs: number; current: boolean };

/** Yönetim paneli: masaüstü uygulamasını kullanan üye (sürüm bilinmiyorsa null) */
export type DesktopUserRow = { uid: string; version: string | null; firstSeenAtMs: number; lastSeenAtMs: number };
