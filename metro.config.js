const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql'); // drizzle migrations
config.resolver.assetExts.push('wasm'); // expo-sqlite web

const final = withNativeWind(config, { input: './global.css', configPath: './tailwind.config.ts' });

// Headers for bundles; the HTML page gets them from scripts/web-dev.mjs (`mise run web`). Wrapped after withNativeWind.
const inner = final.server.enhanceMiddleware;
final.server.enhanceMiddleware = (mw, server) => {
  const next = inner ? inner(mw, server) : mw;
  return (req, res, cont) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return next(req, res, cont);
  };
};
module.exports = final;
