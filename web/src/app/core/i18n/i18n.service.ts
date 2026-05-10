import { Injectable, signal, computed } from '@angular/core';
import { EN } from './en';
import { FR } from './fr';
import { I18nStrings } from './i18n.types';

export type Lang = 'en' | 'fr';

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<Lang>('fr');

  readonly t = computed<I18nStrings>(() =>
    this.lang() === 'fr' ? FR : EN
  );

  toggle(): void {
    this.lang.set(this.lang() === 'fr' ? 'en' : 'fr');
  }
}
