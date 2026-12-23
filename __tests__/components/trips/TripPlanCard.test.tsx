import { fireEvent, render } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import type { PlannedTrip } from '@/api/plannedTrips';
import TripPlanCard from '@/components/trips/planning/TripPlanCard';
import TripPlanCardSkeleton from '@/components/trips/planning/TripPlanCardSkeleton';
import { formatTripDateTime } from '@/components/trips/planning/tripPlanFormatting';
import { createTripPlanCardStyles } from '@/components/trips/planning/TripPlanCard.styles';
import { getThemedColors } from '@/constants/designSystem';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@expo/vector-icons/Feather', () => 'Feather');

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () =>
    new Proxy({}, { get: (_target, key) => String(key) }) as unknown as Record<string, string>,
}));

jest.mock('@/components/ui/UnifiedTravelCard', () => {
  const { View } = require('react-native');
  return function MockUnifiedTravelCard({ contentSlot }: { contentSlot: ReactNode }) {
    return <View>{contentSlot}</View>;
  };
});

jest.mock('@/components/trips/planning/tripFallbackCover', () => ({
  getTripFallbackCover: () => ({ uri: 'fallback.png', key: 'fallback' }),
}));

const trip: PlannedTrip = {
  id: 1,
  slug: 'trip-1',
  title: 'Поездка организатора',
  description: '',
  startDate: '2026-08-01',
  endDate: null,
  startTime: '09:00',
  transport: 'car',
  visibility: 'private',
  seatsTotal: 1,
  startPoint: null,
  status: 'planning',
  organizer: { id: 1, name: 'Организатор', avatarUrl: null },
  route: [],
  routeGeometry: null,
  routeSummary: null,
  routingState: null,
  participants: [],
  coverUrl: null,
  region: 'Минск',
  publishedToCommunity: false,
  report: null,
  isOwner: true,
  myRsvp: 'going',
  createdAt: '2026-07-11T10:00:00Z',
};

// #1313: контроль на реальном компоненте — сырой ISO не должен доезжать до экрана
// ни через дату старта, ни через нечитаемое значение.
describe('TripPlanCard start date rendering', () => {
  const renderedText = (node: Awaited<ReturnType<typeof render>>): string =>
    JSON.stringify(node.toJSON());

  it('renders a local date and time instead of the raw ISO value', async () => {
    const iso = '2026-10-12T09:00:00+00:00';
    const text = renderedText(
      await render(<TripPlanCard trip={{ ...trip, startDate: iso, startTime: null }} />),
    );

    expect(text).not.toContain(iso);
    expect(text).not.toMatch(/T\d{2}:\d{2}/);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    // Конкретный час зависит от зоны прогона; проверяем локализованную форму.
    expect(text).toMatch(/\d{1,2} \S+ 2026 г\.,\s?\d{2}:\d{2}/);
  });

  // #1838: многодневная поездка не должна выглядеть однодневной в «Мои поездки».
  it('renders the trip end as a range', async () => {
    const text = renderedText(
      await render(
        <TripPlanCard
          trip={{ ...trip, startDate: '2026-09-26', endDate: '2026-10-04', startTime: null }}
        />,
      ),
    );

    expect(text).toContain('26 сентября 2026 г. — 4 октября 2026 г.');
  });

  it('renders the unavailable placeholder for an unreadable value', async () => {
    const text = renderedText(
      await render(<TripPlanCard trip={{ ...trip, startDate: 'not-a-date', startTime: null }} />),
    );

    expect(text).not.toContain('not-a-date');
    expect(text).toContain('Дата не указана');
  });
});

// #1314: строка участников собиралась из переводных фрагментов («Едут » + счёт +
// « из ») и печаталась с двойным пробелом. Проверяем сырой вывод: getByText
// нормализует пробелы и такой дефект пропускает.
describe('TripPlanCard participants line', () => {
  const going = (count: number): PlannedTrip => ({
    ...trip,
    seatsTotal: 4,
    isOwner: false,
    participants: Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      name: `Участник ${index + 1}`,
      avatarUrl: null,
      rsvp: 'going' as const,
      role: 'participant' as const,
    })),
  });

  it.each([
    [1, 'Едет 1 из 4'],
    [2, 'Едут 2 из 4'],
    [5, 'Едут 5 из 4'],
  ])('uses the locale plural form for %i going', async (count, expected) => {
    const text = JSON.stringify(await (await render(<TripPlanCard trip={going(count)} />)).toJSON());
    expect(text).toContain(expected);
  });

  it('renders each label as one string instead of glued fragments', async () => {
    const { getByText } = await render(<TripPlanCard trip={going(2)} />);

    // Один цельный дочерний узел: склейка фрагментов дала бы массив с краевыми
    // пробелами, а getByText нормализует их и дефект не поймал бы.
    expect(getByText('Едут 2 из 4').props.children).toBe('Едут 2 из 4');
    expect(getByText('· 2 в списке').props.children).toBe('· 2 в списке');
  });

  // #1342: подпись живёт в `flexDirection: 'row'`; Yoga на Android меряет её по
  // intrinsic-ширине и обрезает системным ellipsis («· 2 в списке» → «· 2 в»),
  // вместо того чтобы перенести. Нужен именно `flex: 1`: одного `flexShrink` мало,
  // потому что при `flexBasis: 'auto'` текст успевает свёрстаться в одну строку до
  // сжатия бокса — проверено на устройстве. Ловим сам стиль: отрисовка в
  // jsdom-хосте усечение не воспроизводит.
  it('measures the participants hint against the available row width', async () => {
    const { getByText } = await render(<TripPlanCard trip={going(2)} />);

    const style = StyleSheet.flatten(getByText('· 2 в списке').props.style);

    expect(style.flex).toBe(1);
    expect(style.width).toBeUndefined();
  });
});

describe('TripPlanCard metadata row sizing', () => {
  it('renders metadata through one flexible label without ellipsis', async () => {
    const { getByText } = await render(<TripPlanCard trip={trip} />);

    const metadata = getByText(
      `На машине · ${formatTripDateTime(trip.startDate, trip.startTime, trip.endDate)}`,
    );

    expect(StyleSheet.flatten(metadata.props.style).flex).toBe(1);
    expect(metadata.props.children).toBe(
      `На машине · ${formatTripDateTime(trip.startDate, trip.startTime, trip.endDate)}`,
    );
    expect(metadata.props.numberOfLines).toBeUndefined();
  });
});

describe('TripPlanCard organizer actions', () => {
  it('counts the organizer when the list response omits them from participants', async () => {
    const { getByText } = await render(<TripPlanCard trip={trip} />);

    expect(getByText('Едет 1 из 1')).toBeTruthy();
    expect(getByText('· 1 в списке')).toBeTruthy();
  });

  it('exposes edit and delete as explicit icon buttons in the action row', async () => {
    const onEditPress = jest.fn();
    const onDeletePress = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <TripPlanCard trip={trip} onEditPress={onEditPress} onDeletePress={onDeletePress} />,
    );

    expect(queryByTestId('trip-plan-card-more-1')).toBeNull();

    await fireEvent.press(getByTestId('trip-plan-card-edit-1'));
    expect(onEditPress).toHaveBeenCalledWith(trip);
    expect(onDeletePress).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('trip-plan-card-delete-1'));
    expect(onDeletePress).toHaveBeenCalledWith(trip);
  });

  // #1660: строка действий отдала 52dp двум значкам владельца, поэтому подпись
  // основной кнопки обязана сжиматься, а не выезжать за её пределы.
  it('lets the primary label shrink next to the owner icon buttons', async () => {
    const { getByText } = await render(
      <TripPlanCard trip={trip} onEditPress={jest.fn()} onDeletePress={jest.fn()} />,
    );

    const manageLabel = getByText('Управлять поездкой');

    expect(StyleSheet.flatten(manageLabel.props.style).flexShrink).toBe(1);
    expect(manageLabel.props.numberOfLines).toBe(1);
  });

  it('keeps the delete icon busy and locked while the trip is being removed', async () => {
    const onEditPress = jest.fn();
    const onDeletePress = jest.fn();
    const { getByTestId } = await render(
      <TripPlanCard trip={trip} onEditPress={onEditPress} onDeletePress={onDeletePress} isDeleting />,
    );

    const deleteButton = getByTestId('trip-plan-card-delete-1');
    expect(deleteButton.props.accessibilityState).toEqual(
      expect.objectContaining({ busy: true, disabled: true }),
    );

    await fireEvent.press(deleteButton);
    await fireEvent.press(getByTestId('trip-plan-card-edit-1'));
    expect(onDeletePress).not.toHaveBeenCalled();
    expect(onEditPress).not.toHaveBeenCalled();
  });

  it('hides owner icon buttons for a participant card', async () => {
    const { queryByTestId } = await render(<TripPlanCard trip={trip} />);

    expect(queryByTestId('trip-plan-card-edit-1')).toBeNull();
    expect(queryByTestId('trip-plan-card-delete-1')).toBeNull();
  });
});


describe('TripPlanCard shared web text slots preserve native wrap contract', () => {
  it.each(['ios', 'android'])('keeps original%s title/metadata styles and unbounded single metadata Text', async platform => {
    const descriptor = Object.getOwnPropertyDescriptor(Platform, 'OS')!
    Object.defineProperty(Platform, 'OS', { configurable: true, value: platform })
    try {
      const colors = getThemedColors(false)
      const styles = createTripPlanCardStyles(colors)
      expect(StyleSheet.flatten(styles.title)).toEqual({ fontSize: 16, fontWeight: '700', color: colors.text })
      expect(StyleSheet.flatten(styles.meta)).toEqual({ fontSize: 13, color: colors.textSecondary, flex: 1 })
      const { getByText } = await render(<TripPlanCard trip={{ ...trip, startDate: '2026-09-26', endDate: '2026-10-04', startTime: null }} />)
      const metadata = getByText(`На машине · ${formatTripDateTime('2026-09-26', null, '2026-10-04')}`)
      expect(metadata.props.numberOfLines).toBeUndefined()
      expect(StyleSheet.flatten(metadata.props.style).flex).toBe(1)
      expect(metadata.props.children).toBe(`На машине · ${formatTripDateTime('2026-09-26', null, '2026-10-04')}`)
      const skeleton = await render(<TripPlanCardSkeleton />)
      const lines = skeleton.getAllByText('\u00a0', { includeHiddenElements: true, normalizer: text => text })
      expect(lines).toHaveLength(8)
      expect(lines.every(line => line.props.children === '\u00a0')).toBe(true)
    } finally { Object.defineProperty(Platform, 'OS', descriptor) }
  })
})

it('names each card action with its trip without widening visual labels', async () => {
  const edit = jest.fn();
  const remove = jest.fn();
  const next = { ...trip, id: 2, title: 'Вторая поездка', isOwner: false };
  const screen = await render(<View>
    <TripPlanCard trip={trip} onEditPress={edit} onDeletePress={remove} />
    <TripPlanCard trip={next} />
  </View>);
  const manage = screen.getByLabelText(`Управлять поездкой: ${trip.title}`);
  const editAction = screen.getByLabelText(`Редактировать поездку: ${trip.title}`);
  const deleteAction = screen.getByLabelText(`Удалить поездку: ${trip.title}`);
  const participant = screen.getByLabelText(`Открыть поездку: ${next.title}`);
  expect(manage.props.testID).toBe('trip-plan-card-manage-1');
  expect(editAction.props.testID).toBe('trip-plan-card-edit-1');
  expect(deleteAction.props.testID).toBe('trip-plan-card-delete-1');
  expect(participant.props.testID).toBe('trip-plan-card-manage-2');
  expect(screen.getByText('Управлять поездкой')).toBeTruthy();
  expect(screen.queryByTestId('trip-plan-card-delete-2')).toBeNull();
  expect(remove).not.toHaveBeenCalled();
});
