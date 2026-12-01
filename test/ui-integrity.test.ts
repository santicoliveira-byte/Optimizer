import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '..');

describe('UI & Architecture Integrity Checks', () => {
  it('does not contain unused 3D dependencies in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    expect(allDeps['@splinetool/runtime']).toBeUndefined();
    expect(allDeps['three']).toBeUndefined();
    expect(allDeps['@types/three']).toBeUndefined();
  });

  it('uses dynamic catalog count instead of hardcoded 364 in DashboardView and index.html', () => {
    const dashboard = fs.readFileSync(path.join(root, 'src/renderer/components/DashboardView.tsx'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
    expect(dashboard).not.toContain('364 otimizações');
    expect(indexHtml).not.toContain('364 otimizações');
  });

  it('uses React.lazy code splitting in App.tsx', () => {
    const appTsx = fs.readFileSync(path.join(root, 'src/renderer/App.tsx'), 'utf8');
    expect(appTsx).toContain('Suspense');
    expect(appTsx).toContain('lazy(() => import(');
  });

  it('keeps main.ts modularized with dedicated IPC modules', () => {
    const ipcDir = path.join(root, 'src/main/ipc');
    expect(fs.existsSync(path.join(ipcDir, 'optimizer-ipc.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ipcDir, 'network-ipc.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ipcDir, 'gaming-ipc.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ipcDir, 'system-ipc.ts'))).toBe(true);

    const mainTs = fs.readFileSync(path.join(root, 'src/main/main.ts'), 'utf8');
    expect(mainTs).toContain('registerOptimizerIpc');
    expect(mainTs).toContain('registerNetworkIpc');
    expect(mainTs).toContain('registerGamingIpc');
    expect(mainTs).toContain('registerSystemIpc');
  });
});
