import Chip from '@/components/ui/Chip';
import type { QuestFilterChipProps } from './QuestFilterChip.types';

/** Native uses the existing shared Chip unchanged. */
export default function QuestFilterChip(props: QuestFilterChipProps) {
    return <Chip {...props} />;
}
