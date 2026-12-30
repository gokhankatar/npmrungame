import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { GIFT_ENDS_AT, GIFT_LIVE } from "~/utils/referral/referral";

/** Oyun hediyesi menüde görünsün mü: GIFT_LIVE kapalıyken yalnızca site sahibine; kampanya bittikten 14 gün sonra kalkar */
export function useGiftVisible() {
  const { waitForAuth } = useAuthReady();
  const owner = ref(false);
  onMounted(async () => {
    if (!GIFT_LIVE) owner.value = isChannelOwner((await waitForAuth().catch(() => null)) || undefined);
  });
  return computed(() => Date.now() < GIFT_ENDS_AT + 14 * 86_400_000 && (GIFT_LIVE || owner.value));
}
