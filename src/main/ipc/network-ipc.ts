import { ipcMain } from 'electron';
import { NetworkPriorityService } from '../engine/network-priority-service';
import { DnsBenchmarkService } from '../engine/dns-benchmark-service';
import { GameTrafficRoutingService } from '../engine/game-traffic-routing-service';
import { NetMergeService } from '../engine/net-merge-service';
import { LicenseService } from '../engine/license-service';

export function registerNetworkIpc(): void {
  ipcMain.handle('optimizer:get-network-priority', async () =>
    NetworkPriorityService.getInstance().getPriorityState()
  );
  ipcMain.handle('optimizer:set-network-priority', async (_, mode: 'ethernet' | 'wifi' | 'auto') =>
    NetworkPriorityService.getInstance().setPriority(mode)
  );

  // DNS Benchmark
  ipcMain.handle('dns:benchmark-all', async () => DnsBenchmarkService.getInstance().benchmarkAll());
  ipcMain.handle('dns:apply', async (_, primaryIp: string, secondaryIp: string) =>
    DnsBenchmarkService.getInstance().applyDns(primaryIp, secondaryIp)
  );
  ipcMain.handle('dns:reset', async () => DnsBenchmarkService.getInstance().resetDnsToDhcp());

  // Game Traffic Routing & QoS
  ipcMain.handle('game-route:get-games', async () => GameTrafficRoutingService.getInstance().getGames());
  ipcMain.handle('game-route:toggle', async (_, gameId: string, enable: boolean) =>
    GameTrafficRoutingService.getInstance().toggleGamePriority(gameId, enable)
  );
  ipcMain.handle('game-route:prioritize-all', async (_, enable: boolean) => {
    if (!LicenseService.getInstance().getStatus().isPro) {
      return {
        success: false,
        count: 0,
        message: 'A priorização simultânea QoS DSCP 46 para todos os jogos requer a versão PRO 👑'
      };
    }
    return GameTrafficRoutingService.getInstance().prioritizeAll(enable);
  });
  ipcMain.handle('game-route:clean-network', async () =>
    GameTrafficRoutingService.getInstance().resetNetworkStackClean()
  );
  ipcMain.handle('game-route:get-stack-status', async () =>
    GameTrafficRoutingService.getInstance().getExitLagStackStatus()
  );
  ipcMain.handle('game-route:apply-stack', async (_, enable: boolean) =>
    GameTrafficRoutingService.getInstance().applyExitLagStack(enable)
  );
  ipcMain.handle('game-route:toggle-wifi-scan', async (_, disable: boolean) =>
    GameTrafficRoutingService.getInstance().toggleWifiScan(disable)
  );
  ipcMain.handle('game-route:get-routes', async () =>
    GameTrafficRoutingService.getInstance().getServerRoutes()
  );
  ipcMain.handle('game-route:add-custom', async (_, name: string, processName: string) =>
    GameTrafficRoutingService.getInstance().addCustomGame(name, processName)
  );
  ipcMain.handle('game-route:remove-custom', async (_, gameId: string) =>
    GameTrafficRoutingService.getInstance().removeCustomGame(gameId)
  );

  // Net-Merge Multi-WAN Connection Fusion
  ipcMain.handle('netmerge:get-status', async () => NetMergeService.getInstance().getStatus());
  ipcMain.handle('netmerge:set-merging', async (_, enabled: boolean) =>
    NetMergeService.getInstance().setMerging(enabled)
  );
  ipcMain.handle('netmerge:set-limit', async (_, adapterName: string, limitMbps: number) =>
    NetMergeService.getInstance().setAdapterLimit(adapterName, limitMbps)
  );
  ipcMain.handle('netmerge:apply-policy', async () =>
    NetMergeService.getInstance().applySimultaneousPolicy()
  );
  ipcMain.handle('netmerge:cleanup', async () => NetMergeService.getInstance().cleanupRoutes());
  ipcMain.handle('netmerge:set-autostart', async (_, enabled: boolean) =>
    NetMergeService.getInstance().setAutostart(enabled)
  );
}
