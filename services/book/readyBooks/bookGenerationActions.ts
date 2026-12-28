// One user-click-only entry for the two bounded book export actions.
// Keep the expensive PDF vendor behind pageExtract's existing dynamic import.
// Both operations still use their shared generation lease and exact asset reader.
export {extractBookPages} from './pageExtract';
export {buildBookPackArchive} from './bookPackArchive';
