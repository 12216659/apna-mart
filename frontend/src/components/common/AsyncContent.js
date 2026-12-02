import ErrorState from './ErrorState';
import EmptyState from './EmptyState';
import Loader from './Loader';

/**
 * Enforces the 4 data states on every data screen:
 *   loading → `loadingView` (skeleton) or spinner · error → ErrorState+retry · empty → EmptyState · else children.
 */
export default function AsyncContent({ loading, error, isEmpty, onRetry, loadingView, empty = {}, children }) {
  if (loading) return loadingView || <Loader />;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (isEmpty) return <EmptyState {...empty} />;
  return children;
}
