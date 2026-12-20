import { privateProfileResponse } from "../../utils/modules/users/accountHttp";
import { parsePrivatePatch } from "../../utils/modules/users/privateFields";

/** POST /api/account/private — telefon / platform oturumu kaydet (null = sil) */
export default defineEventHandler((event) =>
  privateProfileResponse(event, async () => {
    const body = await readBody(event);
    try {
      return parsePrivatePatch(body);
    } catch (e) {
      throw createError({ statusCode: 400, statusMessage: (e as Error).message });
    }
  })
);
