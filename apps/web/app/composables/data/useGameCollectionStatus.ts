import { ref } from "vue";
import { collection, getDocs } from "firebase/firestore";
import { CHANNEL_OWNER_UID } from "~/utils/games/channelOwnerGames";
import { getListDocs } from "~/utils/games/listStore";
import type { Existed_Game_Collection } from "../core/interfaces";

export const useGameCollectionStatus = ($firestore: any) => {
    const gameCollectionStatus = ref<Existed_Game_Collection>(null);
    const isGettingGameStatus = ref(false);

    const getGameCollectionStatus = async (gameId?: string | number) => {
        try {
            isGettingGameStatus.value = true;

            if (!gameId) {
                gameCollectionStatus.value = null;
                return;
            }

            const collectionsMap: {
                key: Existed_Game_Collection;
                name: "completed_games" | "current_games" | "upcoming_games" | "recommended_games";
            }[] = [
                    { key: "completed_games", name: "completed_games" },
                    { key: "current_games", name: "current_games" },
                    { key: "upcoming_games", name: "upcoming_games" },
                    { key: "recommended_games", name: "recommended_games" },
                ];

            for (const col of collectionsMap) {
                const { docs } =
                    col.name === "recommended_games"
                        ? await getDocs(collection($firestore, col.name))
                        : await getListDocs($firestore, CHANNEL_OWNER_UID, col.name);

                const exists = docs.some((doc) => {
                    const data = doc.data() as Record<string, any>;
                    if (col.key === "upcoming_games") {
                        return data?.rawgId === gameId || data?.rawgId === Number(gameId);
                    }
                    return data?.id === gameId || data?.id === Number(gameId);
                });

                if (exists) {
                    gameCollectionStatus.value = col.key;
                    return col.key;
                }
            }

            gameCollectionStatus.value = null;
            return null;
        } catch (err) {
            console.error("useGameCollectionStatus error:", err);
            gameCollectionStatus.value = null;
            return null;
        } finally {
            isGettingGameStatus.value = false;
        }
    };

    return {
        gameCollectionStatus,
        isGettingGameStatus,
        getGameCollectionStatus,
    };
};
