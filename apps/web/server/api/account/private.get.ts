import { privateProfileResponse } from "../../utils/modules/users/accountHttp";

/** GET /api/account/private — giriş yapan üyenin yalnızca kendisine ait gizli alanları */
export default defineEventHandler((event) => privateProfileResponse(event, () => ({})));
