// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_init.sql';
import m0001 from './0001_customer_contact.sql';
import m0002 from './0002_menu_collage_text.sql';
import m0003 from './0003_opening_balance.sql';
import m0004 from './0004_collage_style_theme.sql';
import m0005 from './0005_silent_lifeguard.sql';
import m0006 from './0006_giant_morgan_stark.sql';
import m0007 from './0007_burly_ser_duncan.sql';
import m0008 from './0008_sloppy_the_order.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006,
m0007,
m0008
    }
  }
  