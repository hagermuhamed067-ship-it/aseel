// express.Router() whose handlers may be async: a rejected promise is passed to next(err) (Express 4 does not do this itself).
const express = require('express');

const wrap = (fn) => (typeof fn !== 'function' || fn.length === 4 ? fn : function wrapped(req, res, next) {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.catch === 'function') r.catch(next);
  } catch (e) {
    next(e);
  }
});

module.exports = function Router() {
  const router = express.Router();
  ['get', 'post', 'use', 'all'].forEach((m) => {
    const original = router[m].bind(router);
    router[m] = (...args) => original(...args.map((a) => (Array.isArray(a) ? a.map(wrap) : wrap(a))));
  });
  return router;
};
module.exports.wrap = wrap;
