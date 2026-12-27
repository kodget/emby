import {
  ChartNoAxesCombined, Coins, Crown, Home, MessagesSquare, Settings, Trophy, UserRound,
} from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";

// A destination has the same symbol in the sidebar, bottom bar and More menu.
export const navigationIcons = {
  "/dashboard": Home,
  "/courses": studyIcons.library,
  "/search": studyIcons.search,
  "/decks": studyIcons.slides,
  "/quiz": studyIcons.quiz,
  "/steeplechase": studyIcons.steeplechase,
  "/histology": studyIcons.histology,
  "/microscopy": studyIcons.histology,
  "/pathology-pots": studyIcons.anatomy,
  "/integrated-cases": studyIcons.recall,
  "/postings": studyIcons.calendar,
  "/flashcards": studyIcons.flashcards,
  "/battles": studyIcons.battle,
  "/class": studyIcons.class,
  "/class/curriculum": studyIcons.library,
  "/analytics": ChartNoAxesCombined,
  "/study-plan": studyIcons.calendar,
  "/achievements": Trophy,
  "/community": MessagesSquare,
  "/profile": UserRound,
  "/credits": Coins,
  "/settings": Settings,
  "/premium": Crown,
};
