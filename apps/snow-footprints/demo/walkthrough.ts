import type { DemoScript } from '@x10/shared/demo';

export const script: DemoScript = {
  title: 'Snow Footprints: weather-adjusted retail footfall and staffing',
  persona: 'demo-admin',
  scenes: [
    {
      id: 'hook',
      say: [
        'Fresh snow tells you who actually walked into your shops, and who stayed home because of the storm.',
        'Snow, cold, and wind routinely move store footfall by a third on the same weekday.',
        'Snow Footprints fits each shop to its own weather curve so you compare stores fairly and staff tomorrow properly.',
      ],
      async run(h) {
        await h.goto('/', 'demo-admin');
        await h.pause(1200);
        await h.spotlight(h.page.getByTestId('stage-canvas'), 1200);
        await h.pause(1500);
      },
    },
    {
      id: 'lenses',
      say: [
        'Every pair of dark bootprints represents ten visitors walking off the high street into a doorway.',
        'Switching to the Weather Impact lens shows how much footfall the storm is pulling off each storefront.',
        'The Weather-Normalised Index lens strips weather out completely so stores line up around one point zero.',
      ],
      async run(h) {
        const lensGroup = h.page.getByRole('radiogroup', { name: 'Lens' });
        await h.click(lensGroup.getByRole('radio', { name: 'Weather %' }));
        await h.pause(1200);
        await h.click(lensGroup.getByRole('radio', { name: 'WNI' }));
        await h.pause(1500);
      },
    },
    {
      id: 'today-focus',
      say: [
        'The Today panel ranks what needs attention right now.',
        'Clicking tomorrow’s snow staffing alert jumps straight to the forecast and highlights every store off roster by fifteen percent.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('button', { name: /tomorrow staffing/i }).first());
        await h.pause(1800);
      },
    },
    {
      id: 'view-as',
      say: [
        'Store planners and retail ops leads share the same high street view, while model constants stay admin-only.',
      ],
      async run(h) {
        await h.click(h.page.getByRole('radio', { name: /Planner/i }));
        await h.pause(1200);
        await h.click(h.page.getByRole('radio', { name: /Ops Lead/i }));
        await h.pause(900);
      },
    },
    {
      id: 'thaw-report',
      say: [
        'In the Thaw Report, the snow day three weeks ago looked thirty-five percent down in raw counts.',
        'Once weather is stripped out, every calibrated shop lands right around a Weather-Normalised Index of one.',
        'Pine and Salt Kiosk has fewer than three clean weeks, so it stays marked calibrating with no forecast.',
      ],
      async run(h) {
        await h.goto('/thaw');
        await h.pause(1800);
      },
    },
    {
      id: 'roster-nudge',
      say: [
        'Roster Nudge turns tomorrow’s two-millimetre snow forecast into concrete staff-hour adjustments.',
        'Logging a staffing call records the decision alongside the model’s predicted lift.',
      ],
      async run(h) {
        await h.goto('/roster');
        await h.pause(1000);
        await h.click(h.page.getByRole('button', { name: 'Log call' }).first());
        await h.pause(1500);
      },
    },
    {
      id: 'outro',
      say: [
        'Aggregate door counts, honest weather baselines, and calm staffing calls, all running on Microsoft Fabric Apps.',
      ],
      async run(h) {
        await h.goto('/');
        await h.pause(1500);
      },
    },
  ],
};
