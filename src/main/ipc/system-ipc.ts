import { app, ipcMain, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { ShaderCacheService } from '../engine/shader-cache-service';
import { StartupManagerService } from '../engine/startup-manager-service';
import { RamCleanerService } from '../engine/ram-cleaner-service';
import { RuntimesService } from '../engine/runtimes-service';
import { MsiUtilityService } from '../engine/msi-utility-service';
import { UwpDebloaterService } from '../engine/uwp-debloater-service';
import { WindowsMaintenanceService } from '../engine/windows-maintenance-service';
import { AutoUpdaterService } from '../engine/auto-updater-service';
import { LicenseService } from '../engine/license-service';

export function registerSystemIpc(): void {
  // Shader Cache
  ipcMain.handle('shader-cache:get-status', async () => ShaderCacheService.getInstance().getCacheStatus());
  ipcMain.handle('shader-cache:clean', async (_, id?: string) => ShaderCacheService.getInstance().cleanCache(id));

  // Startup Manager
  ipcMain.handle('startup:get-items', async () => StartupManagerService.getInstance().getStartupItems());
  ipcMain.handle('startup:toggle-item', async (_, item: any, enable: boolean) =>
    StartupManagerService.getInstance().toggleItem(item, enable)
  );
  ipcMain.handle('startup:get-status', async () => StartupManagerService.getInstance().getAppStartupStatus());
  ipcMain.handle('startup:set-status', async (_, enabled: boolean, silent?: boolean) =>
    StartupManagerService.getInstance().setAppStartup(enabled, silent)
  );

  // RAM & Standby List Cleaner
  ipcMain.handle('ram:clean', async () => RamCleanerService.getInstance().cleanRamAndStandby());
  ipcMain.handle('ram:set-compression', async (_, enable: boolean) =>
    RamCleanerService.getInstance().setMemoryCompression(enable)
  );

  // Runtimes & MPO (Multi-Plane Overlay)
  ipcMain.handle('runtimes:get-status', async () => RuntimesService.getInstance().getRuntimesStatus());
  ipcMain.handle('runtimes:install', async (_, item: any) => RuntimesService.getInstance().installRuntime(item));
  ipcMain.handle('runtimes:get-mpo', async () => RuntimesService.getInstance().getMpoStatus());
  ipcMain.handle('runtimes:set-mpo', async (_, disable: boolean) =>
    RuntimesService.getInstance().setMpoDisabled(disable)
  );

  // MSI Mode Utility v3
  ipcMain.handle('msi:get-devices', async () => MsiUtilityService.getInstance().getMsiDevices());
  ipcMain.handle('msi:set-device', async (_, deviceId: string, enable: boolean, priority: any) => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      return {
        success: false,
        message: 'A alteração de interrupções MSI em hardware é exclusiva da versão PRO 👑'
      };
    }
    return MsiUtilityService.getInstance().setDeviceMsi(deviceId, enable, priority);
  });

  // UWP & Windows Bloatware Debloater
  ipcMain.handle('debloat:get-apps', async () => UwpDebloaterService.getInstance().getDebloatApps());
  ipcMain.handle('debloat:uninstall', async (_, appId: string) =>
    UwpDebloaterService.getInstance().uninstallApp(appId)
  );
  ipcMain.handle('debloat:batch-recommended', async () =>
    UwpDebloaterService.getInstance().batchRemoveRecommended()
  );
  ipcMain.handle('debloat:remove-onedrive', async () => UwpDebloaterService.getInstance().removeOneDrive());

  // Windows System Maintenance & Repair
  ipcMain.handle('maint:get-tasks', async () => WindowsMaintenanceService.getInstance().getTasks());
  ipcMain.handle('maint:run-task', async (_, taskId: string) =>
    WindowsMaintenanceService.getInstance().runTask(taskId)
  );
  ipcMain.handle('maint:run-full', async () => WindowsMaintenanceService.getInstance().runFullMaintenance());

  // App Version & Auto Updater
  ipcMain.handle('app:get-version', async () => app.getVersion());

  const versionTrackerFile = path.join(app.getPath('userData'), 'version_tracker.json');

  ipcMain.handle('app:check-update-status', async () => {
    const currentVer = app.getVersion();
    let lastSeenVer = '';
    try {
      if (fs.existsSync(versionTrackerFile)) {
        const data = JSON.parse(fs.readFileSync(versionTrackerFile, 'utf8'));
        lastSeenVer = data.lastSeenVersion || '';
      }
    } catch {}

    const isUpdate = Boolean(lastSeenVer && lastSeenVer !== currentVer);
    if (!lastSeenVer) {
      try {
        fs.writeFileSync(
          versionTrackerFile,
          JSON.stringify({ lastSeenVersion: currentVer, updatedAt: new Date().toISOString() }, null, 2),
          'utf8'
        );
      } catch {}
    }

    return { isUpdate, lastSeenVersion: lastSeenVer, currentVersion: currentVer };
  });

  ipcMain.handle('app:mark-version-seen', async (_, version?: string) => {
    try {
      const ver = version || app.getVersion();
      fs.writeFileSync(
        versionTrackerFile,
        JSON.stringify({ lastSeenVersion: ver, updatedAt: new Date().toISOString() }, null, 2),
        'utf8'
      );
      return { success: true };
    } catch {
      return { success: false };
    }
  });

  ipcMain.handle('updater:check', async () => AutoUpdaterService.getInstance().checkForUpdates());
  ipcMain.handle('updater:download-install', async (_, downloadUrl: string) =>
    AutoUpdaterService.getInstance().downloadAndApplyUpdate(downloadUrl)
  );

  // License PRO
  ipcMain.handle('license:get-status', async () => LicenseService.getInstance().getStatus());
  ipcMain.handle('license:activate', async (_, key: string, name?: string) =>
    LicenseService.getInstance().activate(key, name)
  );
  ipcMain.handle('license:deactivate', async () => LicenseService.getInstance().deactivate());

  // System Settings Deep Links
  ipcMain.handle('system:open-mic-settings', async () => {
    try {
      await shell.openExternal('ms-settings:privacy-microphone');
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });
}
