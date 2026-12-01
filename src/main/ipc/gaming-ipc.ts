import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { LatencyBenchmarkService } from '../engine/latency-benchmark-service';
import { HotkeyService } from '../engine/hotkey-service';
import { ProcessLassoService } from '../engine/process-lasso-service';
import { GpuDriverTweakService } from '../engine/gpu-driver-tweak-service';
import { TimerResolutionService } from '../engine/timer-resolution-service';
import { GameBoosterDaemon } from '../engine/game-booster-daemon';
import { GameConfigTunerService } from '../engine/game-config-tuner-service';
import { HoneSuiteService } from '../engine/hone-suite-service';
import { StreamingOptimizerService } from '../engine/streaming-optimizer-service';
import { BottleneckGameService } from '../engine/bottleneck-game-service';
import { HowManyFpsService } from '../engine/howmanyfps-service';
import { CpuZInspectorService } from '../engine/cpuz-inspector-service';
import { GameSensorService } from '../engine/game-sensor-service';
import { FpsMonitorService } from '../engine/fps-monitor-service';
import { OverlayConfigService } from '../engine/overlay-config-service';
import { RamCleanerService } from '../engine/ram-cleaner-service';
import { GameTrafficRoutingService } from '../engine/game-traffic-routing-service';
import { LicenseService } from '../engine/license-service';

export interface GamingIpcContext {
  getMainWindow: () => BrowserWindow | null;
  toggleOverlayWindow: () => { isOpen: boolean; isClickThrough: boolean };
  setOverlayClickThrough: (ignore: boolean) => { isClickThrough: boolean };
  toggleOverlayGhost: () => { isClickThrough: boolean };
  getOverlayStatus: () => { isOpen: boolean; isClickThrough: boolean };
  setOverlayPositionPreset: (preset: any) => void;
  closeOverlayWindow: () => void;
  toggleBenchmarkHotkeyPressed: () => void;
}

export function registerGamingIpc(ctx: GamingIpcContext): void {
  const notifyProRequired = (feature: string, message: string) => {
    const win = ctx.getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('pro:required', { feature, message });
    }
  };

  // Latency & Timer Benchmark
  ipcMain.handle('latency:run-benchmark', async () => LatencyBenchmarkService.getInstance().runBenchmark());
  ipcMain.handle('latency:set-precision-timer', async (_, enable: boolean) => {
    if (enable && !LicenseService.getInstance().getStatus().isPro) {
      notifyProRequired('timer', 'O temporizador de ultra precisão a 0.500ms requer o Optimizer PRO 👑');
      return { success: false, currentMs: 1.0, message: 'A resolução de 0.500ms requer o Optimizer PRO 👑' };
    }
    return LatencyBenchmarkService.getInstance().setPrecisionTimer(enable);
  });

  // Global Hotkeys
  ipcMain.handle('hotkeys:get-list', async () => HotkeyService.getInstance().getHotkeysList());
  ipcMain.handle('hotkeys:update', async (_, actionId: string, accelerator: string) =>
    HotkeyService.getInstance().updateShortcut(actionId, accelerator)
  );
  ipcMain.handle('hotkeys:reset', async () => HotkeyService.getInstance().resetDefaults());

  // Dynamic Process Lasso & P-Cores
  ipcMain.handle('lasso:get-targets', async () => ProcessLassoService.getInstance().getTargetProcesses());
  ipcMain.handle('lasso:set-priority', async (_, processName: string, priority: any) =>
    ProcessLassoService.getInstance().setProcessPriority(processName, priority)
  );
  ipcMain.handle('lasso:set-affinity', async (_, processName: string, coreIndices: number[]) =>
    ProcessLassoService.getInstance().setProcessAffinity(processName, coreIndices)
  );
  ipcMain.handle('lasso:apply-boost', async (_, processName: string) => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      return {
        success: false,
        message: 'A otimização de núcleos P-Cores via Process Lasso requer a versão Optimizer PRO 👑'
      };
    }
    return ProcessLassoService.getInstance().applyLassoOptimization(processName);
  });
  ipcMain.handle('lasso:add-custom', async (_, processName: string) =>
    ProcessLassoService.getInstance().addCustomProcess(processName)
  );
  ipcMain.handle('lasso:remove-custom', async (_, processName: string) =>
    ProcessLassoService.getInstance().removeCustomProcess(processName)
  );

  // GPU Driver Tweaks (NVIDIA / AMD)
  ipcMain.handle('gpu-tweak:get-overview', async () => GpuDriverTweakService.getInstance().getGpuTweakOverview());
  ipcMain.handle('gpu-tweak:toggle', async (_, settingId: string, enable: boolean) =>
    GpuDriverTweakService.getInstance().toggleSetting(settingId, enable)
  );
  ipcMain.handle('gpu-tweak:apply-competitive', async () => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      notifyProRequired(
        'gpu_competitive',
        'A aplicação do perfil competitivo de drivers GPU (NVIDIA/AMD) é exclusiva do Optimizer PRO 👑'
      );
      return {
        success: false,
        appliedCount: 0,
        message: 'A aplicação do perfil competitivo de drivers GPU (NVIDIA/AMD) é exclusiva da versão PRO 👑'
      };
    }
    return GpuDriverTweakService.getInstance().applyCompetitivePreset();
  });

  // Precision Timer Resolution (0.500ms)
  ipcMain.handle('timer:get-status', async () => TimerResolutionService.getInstance().getResolutionStatus());
  ipcMain.handle('timer:set-precision', async (_, enable: boolean) => {
    if (enable && !LicenseService.getInstance().getStatus().isPro) {
      notifyProRequired('timer', 'O temporizador de alta precisão a 0.500ms é exclusivo do Optimizer PRO 👑');
      return {
        success: false,
        currentMs: 1.0,
        isLockedHalfMs: false,
        message: 'O temporizador de 0.500ms requer a versão Optimizer PRO 👑'
      };
    }
    return TimerResolutionService.getInstance().setPrecisionTimer(enable);
  });

  // 1-Click Tournament eSports Mode
  ipcMain.handle('tournament:activate', async () => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      return {
        success: false,
        message: 'O Modo Torneio com Resolução de Timer 0.500ms é exclusivo da versão Optimizer PRO 👑'
      };
    }
    await TimerResolutionService.getInstance().setPrecisionTimer(true);
    await RamCleanerService.getInstance().cleanRamAndStandby();
    await GpuDriverTweakService.getInstance().applyCompetitivePreset();
    await GameTrafficRoutingService.getInstance().prioritizeAll(true);

    return {
      success: true,
      message: 'Modo Torneio eSports Ativado: 0.500ms Timer, GPU no Máximo, RAM e Rede Otimizadas!'
    };
  });

  ipcMain.handle('tournament:deactivate', async () => {
    await TimerResolutionService.getInstance().setPrecisionTimer(false);
    return {
      success: true,
      message: 'Modo Torneio Desativado: Recursos restaurados ao modo equilibrado.'
    };
  });

  // Background Game Booster Daemon
  ipcMain.handle('booster:get-state', () => GameBoosterDaemon.getInstance().getState());
  ipcMain.handle('booster:set-enabled', (_, enable: boolean) =>
    GameBoosterDaemon.getInstance().setDaemonEnabled(enable)
  );

  // Game Config Tuner
  ipcMain.handle('game-config:get-configs', async () => GameConfigTunerService.getInstance().getGameConfigs());
  ipcMain.handle('game-config:optimize', async (_, gameId: string) => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      notifyProRequired(
        'game_config',
        'A otimização de ficheiros de jogos eSports (CS2, Fortnite, etc.) é exclusiva do Optimizer PRO 👑'
      );
      return {
        success: false,
        message: 'A otimização de configurações de jogos é exclusiva da versão PRO 👑'
      };
    }
    return GameConfigTunerService.getInstance().optimizeConfig(gameId);
  });
  ipcMain.handle('game-config:revert', async (_, gameId: string) =>
    GameConfigTunerService.getInstance().revertConfig(gameId)
  );
  ipcMain.handle('game-config:optimize-all', async () => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      notifyProRequired(
        'game_config',
        'A otimização em lote de jogos eSports (CS2, Fortnite, Valorant, Apex, Roblox) é exclusiva do Optimizer PRO 👑'
      );
      return {
        success: false,
        appliedCount: 0,
        message: 'A otimização em lote de jogos eSports é exclusiva da versão PRO 👑'
      };
    }
    return GameConfigTunerService.getInstance().optimizeAllDetected();
  });

  // Hone eSports Suite
  ipcMain.handle('hone-suite:get-tweaks', async () => HoneSuiteService.getInstance().getHoneTweaks());
  ipcMain.handle('hone-suite:apply-all', async () => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      notifyProRequired(
        'hone_suite',
        'A suite avançada Hone eSports Tweaks (avaliada em 9.99€/mês) está incluída no Optimizer PRO (2,00€ vitalício) 👑'
      );
      return {
        success: false,
        appliedCount: 0,
        message: 'A suite avançada Hone eSports Tweaks (avaliada em 9.99€/mês) está incluída no Optimizer PRO (2,00€ vitalício) 👑'
      };
    }
    return HoneSuiteService.getInstance().applyFullHoneSuite();
  });

  // Discord & OBS Studio Streaming Optimizer
  ipcMain.handle('streaming:get-status', async () => StreamingOptimizerService.getInstance().getStatus());
  ipcMain.handle('streaming:optimize-discord', async () => StreamingOptimizerService.getInstance().optimizeDiscord());
  ipcMain.handle('streaming:optimize-obs', async () => StreamingOptimizerService.getInstance().optimizeObs());
  ipcMain.handle('streaming:clean-discord-cache', async () =>
    StreamingOptimizerService.getInstance().cleanDiscordCache()
  );
  ipcMain.handle('streaming:optimize-all', async () => StreamingOptimizerService.getInstance().optimizeAll());

  // Bottleneck Calculator & Can I Run It
  ipcMain.handle('bottleneck:get-system-rig', async () => BottleneckGameService.getInstance().getSystemRig());
  ipcMain.handle('bottleneck:calculate', async (_, cpuName: string, gpuName: string, resolution: any, workload: any) =>
    BottleneckGameService.getInstance().calculateBottleneck(cpuName, gpuName, resolution, workload)
  );
  ipcMain.handle('cani:get-games', async (_, search?: string, genre?: string) =>
    BottleneckGameService.getInstance().evaluateAllGames(search, genre)
  );

  // HowManyFps
  ipcMain.handle('hmf:query-fps', async (_, options: any) => HowManyFpsService.getInstance().queryFps(options));
  ipcMain.handle('hmf:get-status', async () => HowManyFpsService.getInstance().getStatus());
  ipcMain.handle('hmf:set-api-key', async (_, key: string) => {
    HowManyFpsService.getInstance().setApiKey(key);
    return { success: true };
  });
  ipcMain.handle('hmf:get-api-key', async () => HowManyFpsService.getInstance().getApiKey());

  // CPU-Z Hardware Inspector
  ipcMain.handle('cpuz:get-data', async () => CpuZInspectorService.getInstance().getCpuZData());
  ipcMain.handle('cpuz:run-bench', async (_, mode: 'single' | 'multi' | 'stress') =>
    CpuZInspectorService.getInstance().runCpuBenchmark(mode)
  );
  ipcMain.handle('cpuz:stop-stress', async () => CpuZInspectorService.getInstance().stopStress());
  ipcMain.handle('cpuz:get-live-metrics', async () => CpuZInspectorService.getInstance().getLiveMetrics());

  // Game Sensor
  ipcMain.handle('game-sensor:scan', async () => GameSensorService.getInstance().scanAllInstalledGames());
  ipcMain.handle('game-sensor:add-custom', async (_, gameData: any) =>
    GameSensorService.getInstance().addCustomGame(gameData)
  );
  ipcMain.handle('game-sensor:remove-custom', async (_, gameId: string) =>
    GameSensorService.getInstance().removeCustomGame(gameId)
  );

  // Ultra-Lightweight In-Game Overlay & FPS Benchmark
  ipcMain.handle('overlay:toggle', async () => ctx.toggleOverlayWindow());
  ipcMain.handle('overlay:set-click-through', async (_, ignore: boolean) => ctx.setOverlayClickThrough(ignore));
  ipcMain.handle('overlay:toggle-ghost', async () => ctx.toggleOverlayGhost());
  ipcMain.handle('overlay:get-status', async () => ctx.getOverlayStatus());
  ipcMain.handle('overlay:set-position', async (_, preset: any) => {
    ctx.setOverlayPositionPreset(preset);
    return { success: true };
  });
  ipcMain.handle('overlay:close', async () => {
    ctx.closeOverlayWindow();
    return { success: true };
  });

  ipcMain.handle('fps:get-live', async () => FpsMonitorService.getInstance().getLiveFps());
  ipcMain.handle('overlay:get-config', async () => OverlayConfigService.getInstance().getConfig());
  ipcMain.handle('overlay:update-config', async (_, partial) =>
    OverlayConfigService.getInstance().updateConfig(partial)
  );
  ipcMain.handle('overlay:reset-config', async () => OverlayConfigService.getInstance().resetDefaults());
  ipcMain.handle('overlay:get-fullscreen-support', async () =>
    OverlayConfigService.getInstance().getFullscreenSupportStatus()
  );
  ipcMain.handle('overlay:enable-fullscreen-support', async () =>
    OverlayConfigService.getInstance().enableFullscreenSupport()
  );

  ipcMain.handle('gsync:calculate-cap', async (_, hz?: number) => {
    const refreshRate = hz || FpsMonitorService.getInstance().getRefreshRate();
    return GameConfigTunerService.getInstance().calculateGsyncCap(refreshRate);
  });
  ipcMain.handle('gsync:apply-cap', async (_, cap: number, hz?: number) => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      return {
        currentRefreshRate: hz || 60,
        recommendedCap: cap,
        appliedGames: [],
        success: false,
        message: 'A aplicação automática do teto G-Sync/FreeSync a todos os jogos requer a versão PRO 👑'
      };
    }
    const refreshRate = hz || FpsMonitorService.getInstance().getRefreshRate();
    return GameConfigTunerService.getInstance().applyGsyncCap(cap, refreshRate);
  });

  ipcMain.handle('benchmark:toggle', async () => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      return {
        isRecording: false,
        session: null,
        message: 'A gravação de Benchmark e análise de 1% Lows requer o Optimizer PRO 👑'
      };
    }
    ctx.toggleBenchmarkHotkeyPressed();
    return FpsMonitorService.getInstance().getBenchmarkStatus();
  });
  ipcMain.handle('benchmark:get-status', async () => FpsMonitorService.getInstance().getBenchmarkStatus());
  ipcMain.handle('benchmark:get-history', async () => FpsMonitorService.getInstance().getBenchmarkHistory());
  ipcMain.handle('benchmark:clear-history', async () => FpsMonitorService.getInstance().clearBenchmarkHistory());
  ipcMain.handle('benchmark:export-csv', async () => FpsMonitorService.getInstance().exportBenchmarkCsv());
}
