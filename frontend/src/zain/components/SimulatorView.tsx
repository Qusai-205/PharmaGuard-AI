import { useState } from 'react';
import { Info } from 'lucide-react';
import { type Product, type ScenarioSettings } from '../inventory-engine.js';
import { NumberField } from './NumberField';
import { labels, PlanBoard, presetSettings, type Preset } from './PlanBoard';
import { RobotMark } from './RobotMark';

type Language = 'ar' | 'en';

export function SimulatorView({ defaults, products, lang, draftsVersion, onDraftSaved }: {
  defaults: Pick<ScenarioSettings,"budgetJod"|"horizonDays">; products: Product[]; lang: Language; draftsVersion: number; onDraftSaved: () => void;
}) {
  const t = labels[lang];
  const [settings, setSettings] = useState<ScenarioSettings>({...presetSettings.steady,...defaults});
  const [preset, setPreset] = useState<Preset>('steady');
  const presetButtons: { id: Exclude<Preset, 'custom'>; title: string }[] = [
    { id: 'steady', title: t.baseline },
    { id: 'tightBudget', title: t.tight },
    { id: 'demandSurge', title: t.surge },
    { id: 'delayedSupply', title: t.delayed },
  ];
  const update = (key: keyof ScenarioSettings, value: number) => {
    setSettings((current) => ({ ...current, [key]: value }));
    setPreset('custom');
  };
  const setPresetSettings = (nextPreset: Exclude<Preset, 'custom'>) => {
    setSettings({...presetSettings[nextPreset],...defaults,budgetJod:nextPreset==='tightBudget'?Math.floor(defaults.budgetJod/2):defaults.budgetJod});
    setPreset(nextPreset);
  };
  return <div className="workspace-view simulator-view">
    <div className="workspace-heading">
      <div className="heading-identity"><RobotMark /><div><div className="flow-label">{lang === 'ar' ? 'محاكاة محلية فقط' : 'LOCAL WHAT-IF MODEL'}</div><h1>{t.title}</h1><p>{t.subtitle}</p></div></div>
    </div>
    <div className="simulator-notice" role="note"><Info size={18} /><span>{t.disclaimer}</span></div>
    <section className="panel scenario-controls">
      <div className="scenario-section-heading"><h2>{lang === 'ar' ? 'إعدادات السيناريو' : 'Scenario settings'}</h2><p>{t.customHelp}</p></div>
      <div className="preset-row" role="group" aria-label={lang === 'ar' ? 'إعدادات جاهزة' : 'Presets'}>
        {presetButtons.map((item) => <button key={item.id} type="button" className={preset === item.id ? 'active' : ''}
          onClick={() => setPresetSettings(item.id)} data-testid={`scenario-preset-${item.id}`}>{item.title}</button>)}
        <button type="button" className={preset === 'custom' ? 'active' : ''} onClick={() => { setPreset('custom'); setSettings({ ...settings }); }}
          data-testid="scenario-preset-custom">{t.custom}</button>
      </div>
      <div className="scenario-input-grid">
        <label className="scenario-input"><span>{t.budget}</span><div className="scenario-number-wrap"><NumberField value={settings.budgetJod} min={0} max={100000} testId="scenario-budget"
          onCommit={(value) => update('budgetJod', value)} /><b>{lang === 'ar' ? 'د.أ' : 'JOD'}</b></div></label>
        <label className="scenario-input scenario-range"><span>{t.demand}<strong className="value-pill" data-testid="scenario-demand-value"><bdi dir="ltr">{settings.demandPct > 0 ? '+' : ''}{settings.demandPct}%</bdi></strong></span>
          <input type="range" min="-100" max="300" step="1" value={settings.demandPct} onChange={(event) => update('demandPct', Number(event.target.value))} data-testid="scenario-demand" />
          <small><bdi dir="ltr">−100%</bdi> <bdi dir="ltr">+300%</bdi></small></label>
        <label className="scenario-input"><span>{t.delay}</span><NumberField value={settings.purchaseDelayDays} min={0} max={90} integer testId="scenario-purchase-delay"
          onCommit={(value) => update('purchaseDelayDays', value)} /></label>
        <label className="scenario-input"><span>{t.horizon}</span><NumberField value={settings.horizonDays} min={1} max={84} integer testId="scenario-horizon"
          onCommit={(value) => update('horizonDays', value)} /></label>
        <label className="scenario-input"><span>{t.supplierDelay}</span><NumberField value={settings.extraSupplierDelayDays} min={0} max={90} integer testId="scenario-supplier-delay"
          onCommit={(value) => update('extraSupplierDelayDays', value)} /></label>
        <label className="scenario-input scenario-range"><span>{t.discount}<strong className="value-pill"><bdi dir="ltr">{settings.hypotheticalDiscountPct}%</bdi></strong></span>
          <input type="range" min="0" max="99" step="1" value={settings.hypotheticalDiscountPct} onChange={(event) => update('hypotheticalDiscountPct', Number(event.target.value))} data-testid="scenario-discount" />
          <small><bdi dir="ltr">0%</bdi> <bdi dir="ltr">99%</bdi></small></label>
      </div>
    </section>
    <PlanBoard products={products} lang={lang} settings={settings} draftsVersion={draftsVersion} onDraftSaved={onDraftSaved} />
  </div>;
}
