import type { CSSProperties } from 'react';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import type { QuestFilterChipProps } from './QuestFilterChip.types';

/** These catalog choices have plain text only. A single native web button owns
 * its label and semantics, rather than a second RN Text element inside a button.
 * Other Chip variants (icons/counts/taxonomy) and native remain unchanged.
 */
export default function QuestFilterChip({ label, selected = false, onPress, testID }: QuestFilterChipProps) {
    const colors = useThemedColors();
    const style: CSSProperties = {
        maxWidth: '100%',
        minWidth: 0,
        minHeight: DESIGN_TOKENS.touchTarget.minHeight,
        paddingBlock: DESIGN_TOKENS.spacing.sm,
        paddingInline: DESIGN_TOKENS.spacing.md,
        borderRadius: DESIGN_TOKENS.radii.lg,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
        color: selected ? colors.primaryText : colors.text,
        fontSize: DESIGN_TOKENS.typography.sizes.sm,
        fontWeight: 600,
        // Match the existing RN-Web Chip's selected primary shadow and its
        // ordinary composed web + RN shadow. Web theme colors remain CSS vars.
        boxShadow: selected
            ? `0px 4px 10px ${colors.primary}`
            : `${DESIGN_TOKENS.shadows.light}, 0px 1px 3px rgba(0,0,0,0.04)`,
    };
    return (
        <button type="button" className="quest-catalog-filter-chip" style={style}
            data-testid={testID} aria-label={label} aria-pressed={selected} onClick={onPress}>
            {label}
        </button>
    );
}
