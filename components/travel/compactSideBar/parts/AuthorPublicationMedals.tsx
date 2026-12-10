import { useUserAchievements } from '@/hooks/useAchievementsApi'
import PublicationMedals from '@/components/achievements/PublicationMedals'

export default function AuthorPublicationMedals({ authorId }: { authorId: string }) {
  const { data } = useUserAchievements(authorId)
  return <PublicationMedals earned={data?.earned} />
}
