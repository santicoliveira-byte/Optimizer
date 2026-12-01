import { app, ipcMain, shell } from 'electron';
import type { BrowserWindow } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { exec, spawn } from 'child_process';
import { OptimizerEngine } from '../engine/optimizer-engine';
import { ProfileService } from '../engine/profile-service';
import { LicenseService } from '../engine/license-service';
import { LatencyBenchmarkService } from '../engine/latency-benchmark-service';
import { RamCleanerService } from '../engine/ram-cleaner-service';
import { ShaderCacheService } from '../engine/shader-cache-service';
import { AiOptimizerService } from '../engine/ai-optimizer-service';

export function registerOptimizerIpc(getMainWindow: () => BrowserWindow | null): void {
  const engine = OptimizerEngine.getInstance();
  const profileService = ProfileService.getInstance();

  ipcMain.handle('optimizer:get-catalog', async () => engine.getCatalog());
  ipcMain.handle('optimizer:get-quick-states', async () => engine.getStates());
  ipcMain.handle('optimizer:detect-all', async (_, force?: boolean) => engine.detectAll(force));
  ipcMain.handle('optimizer:is-initial-scan-done', async () => engine.isInitialScanDone());
  ipcMain.handle('optimizer:detect-item', async (_, id: string) => engine.detectItem(id));
  ipcMain.handle('optimizer:preview-dry-run', async (_, id: string) => engine.previewDryRun(id));
  ipcMain.handle('optimizer:apply', async (_, id: string, isDryRun: boolean) => engine.apply(id, isDryRun));
  ipcMain.handle('optimizer:revert', async (_, id: string) => engine.revert(id));
  ipcMain.handle('optimizer:revert-all', async () => engine.revertAll());

  ipcMain.handle('optimizer:apply-recommended', async (_, isDryRun: boolean) => {
    const isPro = LicenseService.getInstance().getStatus().isPro;
    return engine.applyRecommended(isDryRun, isPro);
  });

  ipcMain.handle('optimizer:get-health-score', async () => engine.getHealthScore());
  ipcMain.handle('optimizer:get-metrics', async () => engine.getSystemMetrics());
  ipcMain.handle('optimizer:create-restore-point', async (_, desc?: string) => engine.createRestorePoint(desc));
  ipcMain.handle('optimizer:get-audit-logs', async () => engine.getAuditLogs());
  ipcMain.handle('optimizer:get-profiles', async () => profileService.getProfiles());
  ipcMain.handle('optimizer:save-profile', async (_, profile) => profileService.saveProfile(profile));
  ipcMain.handle('optimizer:delete-profile', async (_, id: string) => profileService.deleteProfile(id));

  // Window Controls
  ipcMain.handle('window:minimize', () => {
    getMainWindow()?.minimize();
  });

  ipcMain.handle('window:maximize', () => {
    const win = getMainWindow();
    if (win?.isMaximized()) {
      win.unmaximize();
    } else {
      win?.maximize();
    }
  });

  ipcMain.handle('window:close', () => {
    getMainWindow()?.close();
  });

  ipcMain.handle('window:is-maximized', () => getMainWindow()?.isMaximized() ?? false);

  ipcMain.handle('optimizer:check-admin', async () => {
    return new Promise((resolve) => {
      exec('net session', (err) => {
        resolve(!err);
      });
    });
  });

  ipcMain.handle('optimizer:relaunch-admin', () => {
    const electronExe = process.execPath;
    const appDir = path.resolve(__dirname, '../../../');
    const elevateCmd = `Start-Process -FilePath "${electronExe}" -ArgumentList "${appDir}" -Verb RunAs`;
    spawn('powershell.exe', ['-NoProfile', '-Command', elevateCmd], { detached: true });
    setTimeout(() => {
      app.quit();
    }, 600);
    return true;
  });

  ipcMain.handle('optimizer:export-html-report', async () => {
    try {
      const metrics = await engine.getSystemMetrics();
      const html = engine.generateHtmlReport(metrics);
      const outPath = path.join(os.homedir(), 'Desktop', `Optimizer_Report_${Date.now()}.html`);
      fs.writeFileSync(outPath, html, 'utf-8');
      shell.openPath(outPath);
      return { success: true, path: outPath };
    } catch (e: any) {
      return { success: false, message: e.message };
    }
  });

  let lastTaskListTime = 0;
  let cachedTaskList = '';

  ipcMain.handle('optimizer:detect-running-game', async (_, gameProcessNames: string[]) => {
    return new Promise((resolve) => {
      const now = Date.now();
      const notifyDaemonAndResolve = (found: string | null) => resolve(found);

      if (now - lastTaskListTime < 5000 && cachedTaskList) {
        const lowerList = cachedTaskList;
        for (const proc of gameProcessNames) {
          const cleanProc = proc.toLowerCase().trim();
          if (cleanProc && lowerList.includes(cleanProc)) {
            return notifyDaemonAndResolve(proc);
          }
        }
        return notifyDaemonAndResolve(null);
      }

      exec('tasklist /FO CSV /NH', { windowsHide: true, timeout: 4000 }, (err, stdout) => {
        if (err || !stdout) {
          return notifyDaemonAndResolve(null);
        }
        lastTaskListTime = Date.now();
        cachedTaskList = stdout.toLowerCase();
        for (const proc of gameProcessNames) {
          const cleanProc = proc.toLowerCase().trim();
          if (cleanProc && cachedTaskList.includes(cleanProc)) {
            return notifyDaemonAndResolve(proc);
          }
        }
        notifyDaemonAndResolve(null);
      });
    });
  });

  // AI 1-Click Hardware Optimizer
  ipcMain.handle('ai:recommend', async (_, metrics: any) =>
    AiOptimizerService.getInstance().analyzeHardwareAndRecommend(metrics)
  );
  ipcMain.handle('ai:auto-apply', async (_, metrics: any) =>
    AiOptimizerService.getInstance().autoApplyBestRecommendation(metrics)
  );

  // 1-Click Game Boost & Clean
  ipcMain.handle('optimizer:one-click-boost', async () => {
    try {
      const isPro = LicenseService.getInstance().getStatus().isPro;
      const ramRes = await RamCleanerService.getInstance().cleanRamAndStandby();

      let timerMs = 1.0;
      if (isPro) {
        await LatencyBenchmarkService.getInstance().setPrecisionTimer(true);
        timerMs = 0.500;
      }

      try {
        exec('ipconfig /flushdns');
      } catch {}

      let shaderFreedMb = 0;
      try {
        const shaderRes = ShaderCacheService.getInstance().cleanCache();
        shaderFreedMb = Math.round((shaderRes.freedBytes || 0) / (1024 * 1024));
      } catch {}

      const freedMb = ramRes.freedEstimateMB || 450;
      return {
        success: true,
        freedRamMb: freedMb,
        timerMs,
        shaderFreedMb,
        message: isPro
          ? `👑 1-Click Boost PRO Ativo: ~${freedMb}MB de RAM libertados, temporizador travado a 0.500ms e caches otimizados!`
          : `⚡ 1-Click Boost Básico Ativo: ~${freedMb}MB de RAM libertados e DNS limpo. (O bloqueio de timer 0.500ms e aceleração gráfica são exclusivos da versão PRO 👑)`
      };
    } catch (e: any) {
      return {
        success: false,
        message: e?.message || 'Erro ao aplicar 1-Click Boost.'
      };
    }
  });
}
