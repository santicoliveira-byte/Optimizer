import { app, BrowserWindow, ipcMain, shell, Tray, Menu, session } from 'electron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { HotkeyService } from './engine/hotkey-service';
import { TimerResolutionService } from './engine/timer-resolution-service';
import { GameBoosterDaemon } from './engine/game-booster-daemon';
import { FpsMonitorService } from './engine/fps-monitor-service';
import { OverlayConfigService } from './engine/overlay-config-service';
import { isSafeExternalUrl } from './engine/security-utils';
import { LicenseService } from './engine/license-service';
import { registerOptimizerIpc } from './ipc/optimizer-ipc';
import { registerNetworkIpc } from './ipc/network-ipc';
import { registerGamingIpc } from './ipc/gaming-ipc';
import { registerSystemIpc } from './ipc/system-ipc';

// Hardware & low-end PC performance switches
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling', 'false');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');

// Critical for In-Game Overlays: prevents Chromium from hiding HUD when games cover screen in Fullscreen
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// Ensure consistent persistent userData directory across Portable and Setup builds
try {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const persistentUserData = path.join(appData, 'Optimizer');
  if (!fs.existsSync(persistentUserData)) {
    fs.mkdirSync(persistentUserData, { recursive: true });
  }
  app.setPath('userData', persistentUserData);
} catch (e) {
  console.error('Failed to set persistent userData path:', e);
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
const isDev = process.env.NODE_ENV === 'development';

// Ensure single-instance application: prevent duplicate overlapping windows
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getAppIconPath(): string {
  const possiblePaths = [
    app.isPackaged ? path.join(process.resourcesPath, 'icon.ico') : '',
    app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : '',
    path.resolve(__dirname, '../../build/icon.ico'),
    path.resolve(__dirname, '../../build/icon.png'),
    path.resolve(app.getAppPath(), 'build/icon.ico'),
    path.resolve(app.getAppPath(), 'build/icon.png')
  ];
  for (const p of possiblePaths) {
    if (p && fs.existsSync(p)) return p;
  }
  return process.execPath;
}

function createWindow() {
  const isSilentLaunch = process.argv.includes('--silent') || process.argv.includes('--minimized');
  const appIcon = getAppIconPath();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 700,
    title: 'Optimizer',
    backgroundColor: '#0B0F19',
    icon: appIcon,
    frame: false,
    titleBarStyle: 'hidden',
    show: !isSilentLaunch,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: true
    }
  });

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    console.log(`[Renderer Log ${level}] ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error(`[Load Error] ${errorCode}: ${errorDescription}`);
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    const rendererPath = path.resolve(app.getAppPath(), 'dist-renderer/index.html');
    mainWindow.loadFile(rendererPath);
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (isDev) {
      if (!navigationUrl.startsWith('http://localhost:5173')) {
        event.preventDefault();
      }
    } else {
      if (!navigationUrl.startsWith('file://')) {
        event.preventDefault();
      }
    }
  });

  mainWindow.webContents.on('will-attach-webview', (e) => {
    e.preventDefault();
  });

  if (!isDev) {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      const isDevTools =
        input.key === 'F12' ||
        (input.control && input.shift && (input.key.toLowerCase() === 'i' || input.key.toLowerCase() === 'j')) ||
        (input.control && input.key.toLowerCase() === 'u');
      if (isDevTools) {
        event.preventDefault();
      }
    });
  }

  mainWindow.on('blur', () => {
    mainWindow?.webContents.send('window:state-changed', { isFocused: false });
  });

  mainWindow.on('focus', () => {
    mainWindow?.webContents.send('window:state-changed', { isFocused: true });
  });

  mainWindow.on('minimize', () => {
    mainWindow?.webContents.send('window:state-changed', { isMinimized: true, isFocused: false });
  });

  mainWindow.on('restore', () => {
    mainWindow?.webContents.send('window:state-changed', { isMinimized: false, isFocused: true });
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function toggleBenchmarkHotkeyPressed() {
  if (!LicenseService.getInstance().getStatus().isPro) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('pro:required', {
        feature: 'benchmark',
        message: 'A gravação de Benchmark e análise de 1% Lows requer o Optimizer PRO 👑'
      });
    }
    return;
  }
  const booster = GameBoosterDaemon.getInstance().getState();
  const res = FpsMonitorService.getInstance().toggleBenchmark(booster.activeGame || 'Jogo');
  const status = FpsMonitorService.getInstance().getBenchmarkStatus();

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    try {
      overlayWindow.webContents.send('benchmark:status-changed', status);
      if (res.session) {
        overlayWindow.webContents.send('benchmark:finished', res.session);
      }
    } catch {}
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('benchmark:status-changed', status);
      mainWindow.webContents.send('hotkey:trigger', {
        action: 'toggle-benchmark',
        message: res.message
      });
      if (res.session) {
        mainWindow.webContents.send('benchmark:finished', res.session);
      }
    } catch {}
  }
}

function createTray() {
  if (tray) return;

  const appIcon = getAppIconPath();
  tray = new Tray(appIcon);
  tray.setToolTip(`Optimizer - Windows Performance & Gaming Engine (v${app.getVersion()})`);

  const updateContextMenu = () => {
    const boosterState = GameBoosterDaemon.getInstance().getState();
    const benchState = FpsMonitorService.getInstance().getBenchmarkStatus();

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Abrir Optimizer',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
        }
      },
      {
        label: overlayWindow && overlayWindow.isVisible() ? 'Ocultar HUD Overlay (Alt+O)' : 'Mostrar HUD Overlay (Alt+O)',
        click: () => {
          toggleOverlayWindow(true);
        }
      },
      {
        label: isOverlayClickThrough ? 'Desativar Modo Fantasma (Alt+G)' : 'Ativar Modo Fantasma (Alt+G)',
        click: () => {
          toggleOverlayGhost();
        }
      },
      {
        label: benchState.isRecording ? '⏹ Parar Benchmark de FPS (Alt+B)' : '🔴 Iniciar Benchmark de FPS (Alt+B)',
        click: () => {
          toggleBenchmarkHotkeyPressed();
        }
      },
      { type: 'separator' },
      {
        label: `Auto Game-Booster: ${boosterState.daemonEnabled ? 'Ativo [✓]' : 'Pausado'}`,
        type: 'checkbox',
        checked: boosterState.daemonEnabled,
        click: () => {
          GameBoosterDaemon.getInstance().setDaemonEnabled(!boosterState.daemonEnabled);
          updateContextMenu();
        }
      },
      {
        label: 'Modo Jogo Ultra',
        click: () => {
          mainWindow?.show();
          mainWindow?.webContents.send('tray:activate-gaming');
        }
      },
      { type: 'separator' },
      {
        label: 'Sair Completamente',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);

    tray?.setContextMenu(contextMenu);
  };

  updateContextMenu();

  tray.on('double-click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

let overlayWindow: BrowserWindow | null = null;
let isOverlayClickThrough = false;
let isOverlayManuallyOpened = false;
let isOverlayUserDismissed = false; // Flag to ensure user manual dismissal (e.g. F11 / Alt+O) is strictly respected
let overlayTopGuard: NodeJS.Timeout | null = null;

function startOverlayTopGuard() {
  if (overlayTopGuard) return;
  overlayTopGuard = setInterval(() => {
    if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
      try {
        overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
        overlayWindow.moveTop();
      } catch {}
    }
  }, 1000);
}

function stopOverlayTopGuard() {
  if (overlayTopGuard) {
    clearInterval(overlayTopGuard);
    overlayTopGuard = null;
  }
}

function getOverlayDimensions(format: 'horizontal' | 'vertical' | 'minimal') {
  if (format === 'vertical') {
    return { width: 220, height: 290 };
  }
  if (format === 'minimal') {
    return { width: 400, height: 40 };
  }
  return { width: 620, height: 44 };
}

function toggleOverlayWindow(isManual: boolean = true) {
  if (!LicenseService.getInstance().getStatus().isPro) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('pro:required', {
        feature: 'overlay',
        message: 'O HUD Overlay em jogo é exclusivo da versão Optimizer PRO 👑'
      });
    }
    return { isOpen: false, isClickThrough: false };
  }

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    if (overlayWindow.isVisible()) {
      overlayWindow.hide();
      stopOverlayTopGuard();
      if (isManual) {
        isOverlayUserDismissed = true;
        isOverlayManuallyOpened = false;
      }
      return { isOpen: false, isClickThrough: isOverlayClickThrough };
    } else {
      overlayWindow.showInactive();
      overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      overlayWindow.moveTop();
      startOverlayTopGuard();
      if (isManual) {
        isOverlayUserDismissed = false;
        isOverlayManuallyOpened = true;
      }
      return { isOpen: true, isClickThrough: isOverlayClickThrough };
    }
  }

  if (isManual) {
    isOverlayUserDismissed = false;
    isOverlayManuallyOpened = true;
  }

  const { screen } = require('electron');
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;
  const cfg = OverlayConfigService.getInstance().getConfig();
  const { width: overlayWidth, height: overlayHeight } = getOverlayDimensions(cfg.format);

  let initialX = Math.max(0, screenWidth - overlayWidth - 20);
  let initialY = 16;
  if (cfg.customPosition && typeof cfg.customPosition.x === 'number' && typeof cfg.customPosition.y === 'number') {
    initialX = Math.max(0, Math.min(cfg.customPosition.x, screenWidth - overlayWidth));
    initialY = Math.max(0, Math.min(cfg.customPosition.y, screenHeight - overlayHeight));
  }

  overlayWindow = new BrowserWindow({
    width: overlayWidth,
    height: overlayHeight,
    x: initialX,
    y: initialY,
    type: 'toolbar', // Critical on Windows: WS_EX_TOOLWINDOW prevents full-screen games from burying or minimizing the overlay!
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    focusable: false,
    fullscreenable: false,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  overlayWindow.showInactive();
  overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.moveTop();
  startOverlayTopGuard();

  let moveSaveTimer: NodeJS.Timeout | null = null;
  overlayWindow.on('moved', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    if (moveSaveTimer) clearTimeout(moveSaveTimer);
    moveSaveTimer = setTimeout(() => {
      try {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          const [curX, curY] = overlayWindow.getPosition();
          OverlayConfigService.getInstance().setCustomPosition(curX, curY);
        }
      } catch {}
    }, 350);
  });

  overlayWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  overlayWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    if (isDev) {
      if (!navigationUrl.startsWith('http://localhost:5173')) {
        event.preventDefault();
      }
    } else {
      if (!navigationUrl.startsWith('file://')) {
        event.preventDefault();
      }
    }
  });

  overlayWindow.webContents.on('will-attach-webview', (e) => {
    e.preventDefault();
  });

  if (!isDev) {
    overlayWindow.webContents.on('before-input-event', (event, input) => {
      const isDevTools =
        input.key === 'F12' ||
        (input.control && input.shift && (input.key.toLowerCase() === 'i' || input.key.toLowerCase() === 'j')) ||
        (input.control && input.key.toLowerCase() === 'u');
      if (isDevTools) {
        event.preventDefault();
      }
    });
  }

  if (isDev) {
    overlayWindow.loadURL('http://localhost:5173/#overlay');
  } else {
    const rendererPath = path.resolve(app.getAppPath(), 'dist-renderer/index.html');
    overlayWindow.loadFile(rendererPath, { hash: 'overlay' });
  }

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    stopOverlayTopGuard();
  });

  return { isOpen: true, isClickThrough: isOverlayClickThrough };
}

function setOverlayPositionPreset(preset: 'top-right' | 'top-left' | 'top-center' | 'bottom-right' | 'bottom-left') {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const { screen } = require('electron');
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;
  const cfg = OverlayConfigService.getInstance().getConfig();
  const { width: overlayWidth, height: overlayHeight } = getOverlayDimensions(cfg.format);

  let x = width - overlayWidth - 20;
  let y = 16;

  switch (preset) {
    case 'top-left':
      x = 20;
      y = 16;
      break;
    case 'top-center':
      x = Math.round((width - overlayWidth) / 2);
      y = 16;
      break;
    case 'bottom-right':
      x = width - overlayWidth - 20;
      y = height - overlayHeight - 20;
      break;
    case 'bottom-left':
      x = 20;
      y = height - overlayHeight - 20;
      break;
    case 'top-right':
    default:
      x = width - overlayWidth - 20;
      y = 16;
      break;
  }

  overlayWindow.setPosition(x, y);
  OverlayConfigService.getInstance().setCustomPosition(x, y);
}

function setOverlayClickThrough(ignore: boolean) {
  isOverlayClickThrough = ignore;
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setIgnoreMouseEvents(ignore, { forward: true });
    try {
      overlayWindow.webContents.send('overlay:ghost-changed', ignore);
    } catch {}
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('overlay:ghost-changed', ignore);
    } catch {}
  }
  return { isClickThrough: isOverlayClickThrough };
}

function toggleOverlayGhost() {
  const next = !isOverlayClickThrough;
  setOverlayClickThrough(next);
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('hotkey:trigger', {
        action: 'toggle-ghost',
        message: next
          ? '👻 Modo Fantasma Ativado! Os cliques passam diretos para o jogo.'
          : '🖱️ Modo Fantasma Desativado! O HUD volta a ser clicável.'
      });
    } catch {}
  }
  return { isClickThrough: next };
}

function registerIpc() {
  const getMainWindow = () => mainWindow;
  registerOptimizerIpc(getMainWindow);
  registerNetworkIpc();
  registerGamingIpc({
    getMainWindow,
    toggleOverlayWindow,
    setOverlayClickThrough,
    toggleOverlayGhost,
    getOverlayStatus: () => ({
      isOpen: Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()),
      isClickThrough: isOverlayClickThrough
    }),
    setOverlayPositionPreset,
    closeOverlayWindow: () => {
      isOverlayManuallyOpened = false;
      isOverlayUserDismissed = true;
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.hide();
        stopOverlayTopGuard();
      }
    },
    toggleBenchmarkHotkeyPressed
  });
  registerSystemIpc();
}

app.whenReady().then(() => {
  // Security Hardening: Allow audio/mic for Peripherals Lab while strictly denying camera, geolocation, notifications, etc.
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details: any) => {
    if ((permission as string) === 'media' || (permission as string) === 'microphone') {
      const mediaTypes = details?.mediaTypes || (details?.mediaType ? [details.mediaType] : []);
      if (mediaTypes.includes('video') && !mediaTypes.includes('audio')) {
        return callback(false);
      }
      return callback(true);
    }
    callback(false);
  });

  session.defaultSession.setPermissionCheckHandler((_webContents, permission, _requestingOrigin, details: any) => {
    if ((permission as string) === 'media' || (permission as string) === 'microphone') {
      const mediaType = details?.mediaType;
      if (mediaType === 'video') {
        return false;
      }
      return true;
    }
    return false;
  });

  // Security Hardening: Dynamic Content-Security-Policy header
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          isDev
            ? "default-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:5173 ws://localhost:5173 https://fonts.googleapis.com https://fonts.gstatic.com data:;"
            : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; connect-src 'self' https:;"
        ]
      }
    });
  });

  registerIpc();
  createWindow();
  if (mainWindow) {
    try {
      HotkeyService.getInstance().setOverlayCallback(toggleOverlayWindow);
      HotkeyService.getInstance().setGhostToggleCallback(toggleOverlayGhost);
      HotkeyService.getInstance().setBenchmarkCallback(toggleBenchmarkHotkeyPressed);
      HotkeyService.getInstance().init(mainWindow);
      GameBoosterDaemon.getInstance().setWindow(mainWindow);

      FpsMonitorService.getInstance().onBenchmarkChange((st) => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          try {
            overlayWindow.webContents.send('benchmark:status-changed', st);
          } catch {}
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          try {
            mainWindow.webContents.send('benchmark:status-changed', st);
          } catch {}
        }
      });
      GameBoosterDaemon.getInstance().setAutoOverlayCallback((show) => {
        if (show) {
          const cfg = OverlayConfigService.getInstance().getConfig();
          // 1. Respeitar configuração de utilizador para auto-abrir
          if (cfg.autoOpenOnGameLaunch === false) {
            return;
          }
          // 2. Se o utilizador fechou/alternou o overlay manualmente com F11 / Alt+O, NUNCA reabrir automaticamente
          if (isOverlayUserDismissed) {
            return;
          }

          if (!overlayWindow || overlayWindow.isDestroyed()) {
            toggleOverlayWindow(false);
          } else if (!overlayWindow.isVisible()) {
            overlayWindow.showInactive();
            overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
            overlayWindow.moveTop();
            startOverlayTopGuard();
          } else {
            // Already visible: reinforce topmost position above the newly focused game
            overlayWindow.setAlwaysOnTop(true, 'screen-saver', 1);
            overlayWindow.moveTop();
          }
        } else {
          // Quando o jogo termina, limpa a flag de dispensa para que o próximo jogo possa abrir limpo
          isOverlayUserDismissed = false;
          // If the user manually opened the overlay via Alt+O, keep it open!
          // Only auto-hide if it was opened solely by the auto game booster daemon
          if (!isOverlayManuallyOpened && overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
            overlayWindow.hide();
            stopOverlayTopGuard();
          }
        }
      });
      GameBoosterDaemon.getInstance().startDaemon();

      OverlayConfigService.getInstance().onConfigChanged((cfg) => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          const { width: newW, height: newH } = getOverlayDimensions(cfg.format);
          const [currentW, currentH] = overlayWindow.getSize();
          if (newW !== currentW || newH !== currentH) {
            overlayWindow.setSize(newW, newH);
          }
          try {
            overlayWindow.webContents.send('overlay:config-changed', cfg);
          } catch {}
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          try {
            mainWindow.webContents.send('overlay:config-changed', cfg);
          } catch {}
        }
      });
    } catch {}
  }
  try {
    createTray();
  } catch {}

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  TimerResolutionService.getInstance().cleanup();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
