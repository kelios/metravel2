/* global module */
// A reviewed page text layer (#5336) adds `.text.<hash>` to a revision and changes no printed file or
// page: saved places, page links and release notes belong to the edition, not to its text layer.
const TEXT_LAYER = /\.text\.[a-f0-9]{12}$/;
const editionRevision = revision => revision.replace(TEXT_LAYER, '');
const sameEdition = (a, b) => typeof a === 'string' && typeof b === 'string' && editionRevision(a) === editionRevision(b);

module.exports = {editionRevision, sameEdition};
