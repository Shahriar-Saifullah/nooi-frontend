"use client";

/**
 * A translator for shared components (support, photos) that customers and
 * vendors both see: identity for customers, the vendor-area tr() for vendors.
 */

import { createContext, useContext } from "react";

export type Translate = (en: string) => string;
export const TextContext = createContext<Translate>((s) => s);
export const useT = () => useContext(TextContext);
