const soundSimilarity = require('../soundSimilarity');

/** The languages the search by sound knows. Each has rules of its own and a field of its own in the index. */
module.exports = [
  require('./pl'),
  require('./uk')
].map(language => Object.assign({}, language, soundSimilarity(language)));
