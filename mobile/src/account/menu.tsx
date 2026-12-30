import type { PageName } from "@/lib/vault/model";
import { BackupDialog } from "~/account/backup-dialog";
import { KeepDialog } from "~/account/keep-dialog";
import { SecuritySheet, SignOutDialog } from "~/account/security";
import { openLink } from "~/note/link-box";
import { syncText } from "~/screens/sync";
import { PAGE_COLORS } from "~/ui/icon";
import { Archive, HardDriveDownload, Import, Info, LogOut, Moon, ShieldCheck, Sun, SunMoon, Trash2 } from "~/ui/icons";
import { MenuItem, MenuLine, present, Sheet, useMenuPages } from "~/ui/layers";
import { Text } from "~/ui/text";
import { useTheme, type ThemeChoice } from "~/ui/theme";
import { usePrivateLock } from "~/vault/door";
import { useSyncState, useVaultState } from "~/vault/vault-provider";
import { SERVER } from "~/device/api";

const LOOKS: [ThemeChoice, string, typeof Sun][] = [
  ["system", "Same as the phone", SunMoon],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
];

/** Also the way to the archive and the trash, which have no place in the bottom bar. */
export const openAccountMenu = (onGo: (page: PageName) => void) => present(<AccountMenu onGo={onGo} />);

function AccountMenu({ onGo }: { onGo: (page: PageName) => void }) {
  const state = useVaultState();
  const sync = useSyncState();
  const lock = usePrivateLock();
  const { choice, choose } = useTheme();
  const { page, go } = useMenuPages<"menu" | "look">("menu");

  if (page === "look") {
    return (
      <Sheet title="Appearance">
        {LOOKS.map(([look, label, icon]) => (
          <MenuItem key={look} icon={icon} label={label} checked={choice === look} onPress={() => choose(look)} />
        ))}
      </Sheet>
    );
  }
  return (
    <Sheet title={"account" in state ? state.account.email : undefined}>
      <Text size="small" color="mutedText" style={{ paddingHorizontal: 20, marginTop: -4, marginBottom: 4 }}>
        {syncText(sync)}
      </Text>
      <MenuLine />
      <MenuItem icon={Archive} paint={PAGE_COLORS.archive} label="Archive" onPress={() => onGo("archive")} />
      <MenuItem icon={Trash2} paint={PAGE_COLORS.trash} label="Trash" onPress={() => onGo("trash")} />
      <MenuItem icon={lock.icon} label={lock.label} onPress={lock.run} />
      <MenuLine />
      <MenuItem icon={ShieldCheck} label="Account and security" onPress={() => present(<SecuritySheet />)} />
      <MenuItem icon={HardDriveDownload} label="Backups" onPress={() => present(<BackupDialog />)} />
      <MenuItem icon={Import} label="Import from Google Keep" onPress={() => present(<KeepDialog />)} />
      <MenuItem icon={SunMoon} label="Appearance" detail={LOOKS.find(([look]) => look === choice)![1]} more onPress={() => go("look")} />
      <MenuItem icon={Info} label="Privacy" onPress={() => openLink(`${SERVER}/privacy`)} />
      <MenuLine />
      <MenuItem icon={LogOut} label="Sign out" onPress={() => present(<SignOutDialog />)} />
    </Sheet>
  );
}
