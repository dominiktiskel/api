const toMultiFields = require('./helper').toMultiFields;
const { startsWithOrdinal } = require('../../helper/streetOrdinal');

/**
  Scoring-only view: house 8 before 8а and 8б, which otherwise score the same and come in any order.
  The phrase field holds whole words, so "8" does not match "8а" there.

  Only for streets which start with a number ("4-й Транзитний провулок"), see helper/streetOrdinal.
  All other queries are left exactly as they were.
**/
module.exports = function( vs ){
  if( !vs.isset('input:housenumber') || !vs.isset('input:street') ){ return null; }

  const street = vs.var('input:street').get();
  if( !startsWithOrdinal(street) ){ return null; }

  return {
    multi_match: {
      type: 'phrase',
      fields: toMultiFields(vs.var('phrase:field').get(), vs.var('lang').get()),
      query: `${street} ${vs.var('input:housenumber').get()}`,
      analyzer: vs.var('phrase:analyzer').get(),
      slop: vs.var('phrase:slop').get()
    }
  };
};
