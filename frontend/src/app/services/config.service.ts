import { Injectable } from '@angular/core';
import { BehaviorSubject, tap } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import { DataService } from './data.service';

export interface ThemeSettings {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  backgroundType: 'solid' | 'gradient';
  backgroundGradient?: string;
  
  // Architectural Signature Controls
  blueprintLinesEnabled: boolean;
  tiltEffectEnabled: boolean;
  codeShadowEnabled: boolean;
  blueprintOpacity: number;
  consoleCardBg: string;
  consoleCardBorder: string;
  successColor: string;
  errorColor: string;
  warningColor: string;
}

export interface SiteConfig {
  logoText: string;
  logoUrl?: string;
  heroTitle1: string;
  heroTitle2: string;
  heroDescription: string;
  consoleTitleExperience: string;
  consoleTitleEducation: string;
  consoleTitleStacksCentral: string;
  consoleTitleStacksSoft: string;
  consoleTitleTerminal: string;
  consoleTitleTab1: string;
  consoleTitleTab2: string;
  consoleTitleTab3: string;
  consoleTitleTab4: string;
  consoleTitleTab5: string;
  
  // Project Dashboard Labels
  projectTitleAnalysis: string;
  projectTitleStack: string;
  projectTitleLinks: string;
  projectTitleActions: string;
  projectLabelChallenge: string;
  projectLabelSolution: string;
  projectLabelImpact: string;

  themeMode: 'light' | 'dark';
  lightTheme: ThemeSettings;
  darkTheme: ThemeSettings;
}


@Injectable({
  providedIn: 'root'
})
export class ConfigService {
  private readonly THEME_MODE_KEY = 'themeMode';
  // Read by the inline script in index.html before Angular boots.
  private readonly THEME_CACHE_KEY = 'themeCache';
  private apiUrl = `${API_CONFIG.baseUrl}/config`;
  private configSubject = new BehaviorSubject<SiteConfig | null>(null);
  config$ = this.configSubject.asObservable();

  constructor(private dataService: DataService) {
    // Aplica el modo inmediatamente (incluso sin estar logueado / sin config cargada todavía)
    this.applyModeOnly(this.themeMode);

    this.loadConfig();
  }

  loadConfig() {
    this.dataService.getConfig().subscribe({
      next: (config) => {
        // Si el usuario ya eligió un modo antes, respétalo.
        const stored = localStorage.getItem(this.THEME_MODE_KEY);
        const storedMode = stored === 'light' || stored === 'dark' ? stored : null;
        
        // Merge to handle new schema fields safely
        const merged = {
          ...config,
          themeMode: storedMode || config.themeMode || 'dark',
          lightTheme: { ...config.lightTheme },
          darkTheme: { ...config.darkTheme }
        };

        this.configSubject.next(merged);
        this.applyTheme(merged);
      },
      error: (err) => console.error('Error loading config', err)
    });
  }

  toggleMode() {
    const current = this.configSubject.value;
    if (!current) {
      const isDark = document.body.classList.contains('dark-mode');
      const nextMode: 'light' | 'dark' = isDark ? 'light' : 'dark';
      localStorage.setItem(this.THEME_MODE_KEY, nextMode);
      this.applyCachedVars(nextMode);
      this.applyModeOnly(nextMode);
      return;
    }

    const newMode = current.themeMode === 'light' ? 'dark' : 'light';
    const updated = { ...current, themeMode: newMode as 'light' | 'dark' };
    
    localStorage.setItem(this.THEME_MODE_KEY, updated.themeMode);
    this.configSubject.next(updated);
    this.applyTheme(updated);
  }

  updateConfig(config: Partial<SiteConfig>) {
    return this.dataService.updateConfig(config).pipe(
      tap((updatedConfig) => {
        this.configSubject.next(updatedConfig);
        this.applyTheme(updatedConfig);
      })
    );
  }

  private applyTheme(config: SiteConfig) {
    const root = document.documentElement;
    const activeTheme = config.themeMode === 'light' ? config.lightTheme : config.darkTheme;
    
    if (!activeTheme) return;

    const mode = config.themeMode === 'light' ? 'light' : 'dark';
    this.setVars(this.buildThemeVars(activeTheme));
    this.applyModeOnly(mode, root);

    try {
      localStorage.setItem(this.THEME_CACHE_KEY, JSON.stringify({
        mode,
        vars: {
          light: config.lightTheme ? this.buildThemeVars(config.lightTheme) : undefined,
          dark: config.darkTheme ? this.buildThemeVars(config.darkTheme) : undefined
        }
      }));
    } catch {
      // Storage unavailable: the theme still applies once the config loads.
    }
  }

  private buildThemeVars(theme: ThemeSettings): Record<string, string> {
    const solid = theme.backgroundType === 'solid';
    return {
      // Apply Colors
      '--primary': theme.primaryColor,
      '--primary-glow': theme.primaryColor + '4d', // 30% alpha
      '--primary-gradient': `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`,
      '--secondary': theme.secondaryColor,
      '--accent': theme.accentColor,
      '--text-main': theme.textColor,
      '--text-dim': theme.textColor + 'b3', // 70% alpha
      '--bg-color': solid ? theme.backgroundColor : 'transparent',
      '--bg-gradient': solid ? 'none' : theme.backgroundGradient || '',

      '--bp-opacity': theme.blueprintLinesEnabled ? (theme.blueprintOpacity || 0.1).toString() : '0',
      '--tilt-effect': theme.tiltEffectEnabled ? 'translateZ(20px) rotateX(1deg) rotateY(-1deg)' : 'none',
      '--shadow-opacity': theme.codeShadowEnabled ? '0.15' : '0',

      // Granular Console Colors
      '--panel-bg': theme.consoleCardBg || 'rgba(255, 255, 255, 0.03)',
      '--glass-stroke': theme.consoleCardBorder || 'rgba(255, 255, 255, 0.1)',

      // New Dynamic Variables
      '--success': theme.successColor || '#10b981',
      '--error': theme.errorColor || '#ef4444',
      '--warning': theme.warningColor || '#fbbf24',

      // Soft variants (15% opacity)
      '--primary-soft': theme.primaryColor + '26',
      '--accent-soft': theme.accentColor + '26'
    };
  }

  private setVars(vars: Record<string, string>) {
    const root = document.documentElement;
    Object.entries(vars).forEach(([key, value]) => root.style.setProperty(key, value));
  }

  private readThemeCache(): { mode?: 'light' | 'dark'; vars?: Record<string, Record<string, string>> } | null {
    try {
      return JSON.parse(localStorage.getItem(this.THEME_CACHE_KEY) || 'null');
    } catch {
      return null;
    }
  }

  private applyCachedVars(mode: 'light' | 'dark') {
    const vars = this.readThemeCache()?.vars;
    if (vars?.[mode]) {
      this.setVars(vars[mode]);
      return;
    }
    Object.values(vars || {}).forEach(cached =>
      Object.keys(cached || {}).forEach(key => document.documentElement.style.removeProperty(key))
    );
  }

  get themeMode(): 'light' | 'dark' {
    const stored = localStorage.getItem(this.THEME_MODE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    const cfg = this.configSubject.value;
    return cfg?.themeMode || this.readThemeCache()?.mode || 'dark';
  }

  private applyModeOnly(mode: 'light' | 'dark', root: HTMLElement = document.documentElement) {
    root.setAttribute('data-theme', mode);
    if (mode === 'light') {
      root.style.setProperty('--panel-bg', 'rgba(255, 255, 255, 0.7)');
      root.style.setProperty('--glass-stroke', 'rgba(0, 0, 0, 0.08)');
      document.body.classList.add('light-mode');
      document.body.classList.remove('dark-mode');
    } else {
      root.style.setProperty('--panel-bg', 'rgba(255, 255, 255, 0.03)');
      root.style.setProperty('--glass-stroke', 'rgba(255, 255, 255, 0.1)');
      document.body.classList.add('dark-mode');
      document.body.classList.remove('light-mode');
    }
  }


}
