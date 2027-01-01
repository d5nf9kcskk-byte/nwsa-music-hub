import { createContext } from 'react';

/** The event open inside the Admin Panel's calendar (#view-first), or '' on
 *  the members' own page. Personnel builds only: the pure mark lets the
 *  school's build drop it. */
export const OfficeEvent = /* @__PURE__ */ createContext('');
