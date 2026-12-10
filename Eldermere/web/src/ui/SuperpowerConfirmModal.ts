import { SUPERPOWER_COOLDOWN_TURNS } from '../game/rules';
import type { FactionId } from '../game/types';
import { FACTION_HERALDRY } from './Screens';
import { renderFactionSuperpowerIcon, renderIcon } from './icons';

export interface SuperpowerConfirmModalViewModel {
  faction: FactionId;
  name: string;
  description: string;
  cooldownTurns?: number;
  /** @deprecated Superpowers are free once unlocked in the Codex; kept optional for compatibility. */
  cost?: number;
  /** @deprecated Kept optional for compatibility. */
  uses?: number;
}

export interface SuperpowerConfirmModalCallbacks {
  onConfirm: () => void;
  onCancel?: () => void;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class SuperpowerConfirmModal {
  private readonly root: HTMLElement;
  private readonly callbacks: SuperpowerConfirmModalCallbacks;
  private openState = false;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, callbacks: SuperpowerConfirmModalCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop superpower-confirm-modal hidden';
    this.root.setAttribute('role', 'alertdialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Confirm Superpower');
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) {
        this.cancel();
      }
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.openState) {
        e.stopPropagation();
        this.cancel();
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public open(vm: SuperpowerConfirmModalViewModel): void {
    this.openState = true;
    this.render(vm);
    this.root.classList.remove('hidden');
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
  }

  public cancel(): void {
    if (!this.openState) return;
    this.close();
    this.callbacks.onCancel?.();
  }

  public destroy(): void {
    this.openState = false;
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.remove();
  }

  private render(vm: SuperpowerConfirmModalViewModel): void {
    const heraldry = FACTION_HERALDRY[vm.faction];
    const cooldownTurns = vm.cooldownTurns ?? SUPERPOWER_COOLDOWN_TURNS;
    const kickerText = `Realm Superpower · ${cooldownTurns}-Turn Cooldown`;
    const ctaText = 'Unleash';

    this.root.setAttribute('aria-label', `Unleash ${vm.name}?`);
    this.root.innerHTML = `
      <div class="modal-panel superpower-confirm-panel" style="--sp-heraldry: ${heraldry};">
        <div class="sp-confirm-crest" aria-hidden="true">
          ${renderFactionSuperpowerIcon(vm.faction, 'icon icon-lg')}
        </div>
        <div class="sp-confirm-kicker">${esc(kickerText)}</div>
        <h2 class="sp-confirm-title">Unleash ${esc(vm.name)}?</h2>
        <p class="sp-confirm-desc">${esc(vm.description)}</p>
        <div class="sp-confirm-note">
          <span>Ready again in ${cooldownTurns} ${cooldownTurns === 1 ? 'turn' : 'turns'} after use</span>
        </div>
        <div class="sp-confirm-actions">
          <button type="button" class="btn btn-secondary" data-sp-confirm-cancel>
            Cancel
          </button>
          <button type="button" class="btn btn-cta" data-sp-confirm-ok>
            <span>${esc(ctaText)}</span>
            ${renderIcon('chevronRight', 'icon icon-sm')}
          </button>
        </div>
      </div>
    `;

    this.root
      .querySelector<HTMLButtonElement>('[data-sp-confirm-cancel]')
      ?.addEventListener('click', () => {
        this.cancel();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-sp-confirm-ok]')
      ?.addEventListener('click', () => {
        if (!this.openState) return;
        this.close();
        this.callbacks.onConfirm();
      });
  }
}
