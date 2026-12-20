import { useAdminBulkDelete } from "~/composables/admin/useAdminBulkDelete";
export { removeListGames as batchDeleteUserListGames } from "~/utils/games/listStore";

/** Panel listelerinde çoklu seçim + silme */
export function usePanelBulkEdit() {
  return useAdminBulkDelete((item) => item.firestoreId);
}
