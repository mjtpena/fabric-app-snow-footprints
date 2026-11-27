import { CloudSnow, FileSpreadsheet, Footprints, Info, LineChart, Trophy, Users } from 'lucide-react';

import { mountApp } from '@x10/shared/runtime';

import { App } from './App';
import { config } from './app.config';
import './index.css';

const icons: Record<string, React.ReactNode> = {
  '/': <Footprints className="h-4 w-4" />,
  '/doormat': <FileSpreadsheet className="h-4 w-4" />,
  '/weather': <CloudSnow className="h-4 w-4" />,
  '/trail': <LineChart className="h-4 w-4" />,
  '/roster': <Users className="h-4 w-4" />,
  '/thaw': <Trophy className="h-4 w-4" />,
  '/about': <Info className="h-4 w-4" />,
};

mountApp(
  {
    ...config,
    nav: config.nav?.map((item) => ({ ...item, icon: icons[item.to] })),
  },
  <App />,
);
