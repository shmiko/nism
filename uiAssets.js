const express = require('express');

function createUiAssetsMiddleware(publicDir) {
  const serveVersionedAssets = express.static(publicDir, { maxAge: '1y', immutable: true });
  const serveUnversionedAssets = express.static(publicDir, { maxAge: 0 });

  return function uiAssets(req, res, next) {
    if (req.query.v && /\.(?:css|js)$/i.test(req.path)) {
      return serveVersionedAssets(req, res, next);
    }
    return serveUnversionedAssets(req, res, next);
  };
}

module.exports = { createUiAssetsMiddleware };
