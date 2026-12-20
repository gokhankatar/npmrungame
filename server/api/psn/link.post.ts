import { exchangeNpsso, fetchPsnLinkProfile, psnError } from "../../utils/integrations/psn/psnApi";

export default defineEventHandler(async (event) => {
  const body = await readBody<{ npsso?: string }>(event);
  const npsso = String(body?.npsso || "").trim();

  try {
    const tokens = await exchangeNpsso(npsso);
    const profile = await fetchPsnLinkProfile(tokens.accessToken);

    return {
      success: true,
      data: {
        ...profile,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
      },
    };
  } catch (error: any) {
    if (error?.statusCode) throw error;
    const raw = String(error?.message || "");
    const friendly = /accountId|Bad Request/i.test(raw)
      ? "PlayStation profili okunamadı — kodu yenileyip tekrar dene"
      : raw || "PlayStation hesabı bağlanamadı";
    throw psnError(friendly, 500, error);
  }
});
