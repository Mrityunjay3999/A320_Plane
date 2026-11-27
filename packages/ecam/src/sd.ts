// SPDX-License-Identifier: GPL-3.0-only
// SD page selection, ported from FlyByWire DmcSdPageLogic.ts (updateFlightPhasePage +
// ECP manual selection) @ a8682e49, GPL-3.0. Confirmation delays are trainer values (UNVERIFIED).
import { arinc, type Get } from './fwc';

export type SdPage = 'ENG' | 'BLEED' | 'PRESS' | 'ELEC' | 'HYD' | 'FUEL' | 'APU' | 'COND' | 'DOOR' | 'WHEEL' | 'FCTL' | 'CRZ' | 'STS';
export const SD_SOURCE = 'fbw-a32nx/src/systems/systems-host/systems/DmcSdPageLogic/DmcSdPageLogic.ts';

export class SdLogic {
  /** Manually selected page (ECP key), or null for flight-phase (automatic) mode. */
  manual: SdPage | null = null;
  private apuAbove95For = 0;

  /** Automatic page for the current flight phase (DmcSdPageLogic.updateFlightPhasePage). */
  flightPhasePage(get: Get, flightPhase: number, dtS: number): SdPage {
    const n = arinc(get('APU_N'));
    const apuN = n.ssm === 3 ? n.value : 0;
    this.apuAbove95For = apuN > 95 ? this.apuAbove95For + dtS : 0;
    const apuAbove95Confirmed = this.apuAbove95For >= 10; // FBW confirm node; 10 s UNVERIFIED
    // XMLVAR_ENG_MODE_SEL: 0 CRANK, 1 NORM, 2 IGN/START (FBW confirm node delay omitted)
    const engModeSel = get('XMLVAR_ENG_MODE_SEL');
    const oneEngOff = get('ENGINE_STATE:1') !== 1 || get('ENGINE_STATE:2') !== 1;
    if (engModeSel === 0 || (oneEngOff && engModeSel === 2)) return 'ENG';
    if (get('OVHD_APU_MASTER_SW_PB_IS_ON') > 0.5 && !apuAbove95Confirmed) return 'APU';
    if (flightPhase === 1 || flightPhase === 10) return 'DOOR';
    if (flightPhase === 2) return 'WHEEL';
    if ([3, 4, 5].includes(flightPhase)) return 'ENG';
    if ([7, 8, 9].includes(flightPhase)) return 'WHEEL';
    return 'CRZ';
  }

  /** ECP page key: selects the page; pressing the lit key again returns to automatic mode. */
  press(page: SdPage) {
    this.manual = this.manual === page ? null : page;
  }

  page(get: Get, flightPhase: number, dtS: number): { page: SdPage; manual: boolean } {
    const auto = this.flightPhasePage(get, flightPhase, dtS);
    return this.manual ? { page: this.manual, manual: true } : { page: auto, manual: false };
  }
}
