import { createContext, useContext } from 'react';

/** Field phones get bigger type (+2px) and 56px targets (branding §3). */
export const FieldModeContext = createContext(false);
export const useFieldMode = () => useContext(FieldModeContext);
/** Field text size setting (1 = normal); scales every Txt on Field pages. */
export const TextScaleContext = createContext(1);
