const peliasQuery = require('pelias-query');
const focusPointFilter = require('./focus_point_distance_filter');

/** The same hard filters as in the autocomplete query, for the queries that run when it found nothing. */
module.exports = (query) => {
  query.filter(peliasQuery.view.sources);
  query.filter(peliasQuery.view.layers);
  query.filter(peliasQuery.view.boundary_rect);
  query.filter(peliasQuery.view.boundary_circle);
  query.filter(peliasQuery.view.leaf.multi_match('boundary_country'));
  query.filter(peliasQuery.view.categories);
  query.filter(peliasQuery.view.boundary_gid);
  query.filter(focusPointFilter);
};
