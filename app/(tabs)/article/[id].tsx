// Expo Router requires a fallback sibling even when web/native routes exist.
// Resolve the functional screen through Metro outside app/ so require.context
// cannot retain a second implementation (and unused rating-only dependencies)
// in the supported platform bundle.
export { default } from '@/components/article/ArticleRouteFallback'
