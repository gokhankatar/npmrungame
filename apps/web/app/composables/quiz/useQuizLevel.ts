import { asLevel, type QuizLevel } from "~/utils/quiz/quiz";

const KEY = "npmrungame.quiz.level.v1";

/** Oyuncunun tercih ettiği zorluk; tarayıcıda saklanır, tüm quiz sayfaları paylaşır */
export function useQuizLevel() {
  const level = useState<QuizLevel>("quiz-level", () => 2);
  onMounted(() => {
    try {
      level.value = asLevel(localStorage.getItem(KEY));
    } catch {
      /* saklama kapalı: varsayılan orta */
    }
  });
  function setLevel(l: QuizLevel) {
    level.value = l;
    try {
      localStorage.setItem(KEY, String(l));
    } catch {
      /* saklama kapalı */
    }
  }
  return { level, setLevel };
}
