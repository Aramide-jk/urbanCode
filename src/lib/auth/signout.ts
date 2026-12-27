import { createClient } from "@/lib/supabase/client";
import { countUnsyncedWork } from "@/lib/offline";
import { listArtisanWork } from "@/lib/offline-artisans";

export async function signOutOfWorkspace(): Promise<boolean> {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    try {
      const artisanWork = await listArtisanWork(data.user.id);
      const count = await countUnsyncedWork(data.user.id) + artisanWork.filter(item => item.status !== "synced").length;
      if (count > 0 && !window.confirm(`${count} unsynchronized work item${count === 1 ? " is" : "s are"} still stored on this device. Signing out will keep them here, but they will not sync until this account signs in again. Sign out anyway?`)) return false;
    } catch {
      if (!window.confirm("Offline work could not be checked. Unsynced drafts may remain on this device. Sign out anyway?")) return false;
    }
  }
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  return true;
}
