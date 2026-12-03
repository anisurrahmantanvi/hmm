import { Suspense, useEffect } from 'react'
import { lazyPage, preloadPages } from './lazyPage'
import { Route, Routes } from 'react-router-dom'
import { AuthProvider } from './AuthProvider'
import { BadgesProvider } from './BadgesProvider'
import { ConfigGate, ProtectedRoute, PublicOnlyRoute, Splash } from './guards'
import { AppShell } from '@/components/layout/AppShell'

// Every screen is its own chunk so the first load stays small on slow mobile connections.
const LoginPage = lazyPage(() => import('@/pages/auth/Login'))
const SignupPage = lazyPage(() => import('@/pages/auth/Signup'))
const ForgotPasswordPage = lazyPage(() => import('@/pages/auth/ForgotPassword'))
const AuthCallbackPage = lazyPage(() => import('@/pages/auth/AuthCallback'))
const ResetPasswordPage = lazyPage(() => import('@/pages/auth/ResetPassword'))
const OnboardingPage = lazyPage(() => import('@/pages/auth/Onboarding'))

const HomePage = lazyPage(() => import('@/pages/Home'))
const AiChatPage = lazyPage(() => import('@/pages/AiChat'))
const AdminPage = lazyPage(() => import('@/pages/Admin'))
const AllInOnePage = lazyPage(() => import('@/pages/AllInOne'))
const DiscoverPage = lazyPage(() => import('@/pages/Discover'))
const CreatePage = lazyPage(() => import('@/pages/Create'))
const CreatorInsightsPage = lazyPage(() => import('@/pages/settings/CreatorInsights'))
const CloseFriendsPage = lazyPage(() => import('@/pages/settings/CloseFriends'))
const RestrictedPage = lazyPage(() => import('@/pages/settings/Restricted'))
const ChatDisappearingPage = lazyPage(() => import('@/pages/ChatDisappearing'))
const ChatMediaPage = lazyPage(() => import('@/pages/ChatMedia'))
const LoginActivityPage = lazyPage(() => import('@/pages/settings/LoginActivity'))
const DealsHubPage = lazyPage(() => import('@/pages/deals/DealsHub'))
const DealRoomPage = lazyPage(() => import('@/pages/deals/DealRoom'))
const StoryCreatePage = lazyPage(() => import('@/pages/stories/StoryCreate'))
const StoryViewerPage = lazyPage(() => import('@/pages/stories/StoryViewer'))
const PostDetailPage = lazyPage(() => import('@/pages/PostDetail'))
const ProfilePage = lazyPage(() => import('@/pages/Profile'))
const FollowListPage = lazyPage(() => import('@/pages/FollowList'))
const SavedPage = lazyPage(() => import('@/pages/Saved'))
const NotificationsPage = lazyPage(() => import('@/pages/Notifications'))
const InboxPage = lazyPage(() => import('@/pages/Inbox'))
const ChatPage = lazyPage(() => import('@/pages/Chat'))
const CommunitiesPage = lazyPage(() => import('@/pages/Communities'))
const CommunityDetailPage = lazyPage(() => import('@/pages/CommunityDetail'))
const CommunityFormPage = lazyPage(() => import('@/pages/CommunityForm'))
const CallPage = lazyPage(() => import('@/pages/Call'))
const ReportPage = lazyPage(() => import('@/pages/Report'))
const NotFoundPage = lazyPage(() => import('@/pages/NotFound'))

const ReelsPage = lazyPage(() => import('@/pages/Reels'))
const ReelPlayerPage = lazyPage(() => import('@/pages/Reels').then((m) => ({ default: m.ReelPlayerPage })))
const ReelCreatePage = lazyPage(() => import('@/pages/reels/ReelCreate'))
const MessageSettingsPage = lazyPage(() => import('@/pages/MessageSettings'))
const SettingsSectionPage = lazyPage(() => import('@/pages/settings/SettingsSection'))
const MenuPage = lazyPage(() => import('@/pages/Menu'))
const PrivacyPolicyPage = lazyPage(() => import('@/pages/PrivacyPolicy'))
const FriendRequestsPage = lazyPage(() => import('@/pages/FriendRequests'))
const FriendsPage = lazyPage(() => import('@/pages/Friends'))
const SettingsHomePage = lazyPage(() => import('@/pages/settings/SettingsHome'))
const MessagePrivacyPage = lazyPage(() => import('@/pages/MessagePrivacy'))
const ChatLookPage = lazyPage(() => import('@/pages/ChatLook'))
const ArchivedChatsPage = lazyPage(() => import('@/pages/ArchivedChats'))
const EditProfilePage = lazyPage(() => import('@/pages/settings/EditProfile'))
const PagesHomePage = lazyPage(() => import('@/pages/pages/PagesHome'))
const PageViewPage = lazyPage(() => import('@/pages/pages/PageView'))
const PageFormPage = lazyPage(() => import('@/pages/pages/PageForm'))
const FeedbackPage = lazyPage(() => import('@/pages/settings/Feedback'))
const SupportStatusPage = lazyPage(() => import('@/pages/settings/SupportStatus'))
const HelpCenterPage = lazyPage(() => import('@/pages/settings/HelpCenter'))
const AboutPage = lazyPage(() => import('@/pages/settings/About'))
const TermsPage = lazyPage(() => import('@/pages/Terms'))
const NotificationPrefsPage = lazyPage(() => import('@/pages/settings/NotificationPrefs'))
const YourDataPage = lazyPage(() => import('@/pages/settings/YourData'))
const DeactivatePage = lazyPage(() => import('@/pages/settings/Deactivate'))
const MyMediaPage = lazyPage(() => import('@/pages/settings/MyMedia'))
const CopyTextPage = lazyPage(() => import('@/pages/settings/CopyText'))
const ActivityLogPage = lazyPage(() => import('@/pages/settings/ActivityLog'))
const PageNotificationsPage = lazyPage(() => import('@/pages/pages/PageNotifications'))
const HiddenWordsPage = lazyPage(() => import('@/pages/settings/HiddenWordsPage'))
const WellbeingPage = lazyPage(() => import('@/pages/settings/Wellbeing'))
const HiddenPostsPage = lazyPage(() => import('@/pages/settings/FeedLists').then((m) => ({ default: m.HiddenPostsPage })))
const SnoozedPage = lazyPage(() => import('@/pages/settings/FeedLists').then((m) => ({ default: m.SnoozedPage })))
const SearchHistoryPage = lazyPage(() => import('@/pages/settings/SearchHistoryPage'))
const FavoritesPage = lazyPage(() => import('@/pages/settings/FavoritesPage'))
const ProfileCustomizationPage = lazyPage(() => import('@/pages/settings/ProfileCustomization'))
const PageChatPage = lazyPage(() => import('@/pages/pages/PageChat'))
const PageInboxPage = lazyPage(() => import('@/pages/pages/PageInbox'))
const PageSettingsPage = lazyPage(() => import('@/pages/pages/PageSettings'))
const PagePolicyPage = lazyPage(() => import('@/pages/pages/PagePolicy'))
const DisplayPrefsPage = lazyPage(() => import('@/pages/settings/DisplayPrefsPage'))
const MarketHomePage = lazyPage(() => import('@/pages/market/MarketHome'))
const MarketSellPage = lazyPage(() => import('@/pages/market/MarketSell'))
const MarketListingPage = lazyPage(() => import('@/pages/market/MarketListing'))
const MarketMinePage = lazyPage(() => import('@/pages/market/MarketMine'))
const TwoFactorPage = lazyPage(() => import('@/pages/settings/TwoFactor'))
const TrustedDevicesPage = lazyPage(() => import('@/pages/settings/TrustedDevices'))
const SecurityAlertsPage = lazyPage(() => import('@/pages/settings/SecurityAlerts'))
const ChangeEmailPage = lazyPage(() => import('@/pages/settings/ChangeEmail'))
const ChangePasswordPage = lazyPage(() => import('@/pages/settings/ChangePassword'))
const PrivacyPage = lazyPage(() => import('@/pages/settings/Privacy'))
const BlockedPage = lazyPage(() => import('@/pages/settings/Blocked'))
const AccountPage = lazyPage(() => import('@/pages/settings/Account'))

/** Signed-in layout plus the shared realtime badge counters (one subscription for the whole session). */
function SignedInLayout() {
  useEffect(() => { preloadPages() }, [])
  return (
    <BadgesProvider>
      <AppShell />
    </BadgesProvider>
  )
}

export function App() {
  return (
    <ConfigGate>
      <AuthProvider>
        <Suspense fallback={<Splash />}>
          <Routes>
            {/* Signed-out only */}
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            </Route>

            {/* Public pages */}
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />

            {/* Email links: must work whatever the auth state is */}
            <Route path="/auth/callback" element={<AuthCallbackPage />} />
            <Route path="/auth/reset" element={<ResetPasswordPage />} />

            {/* Signed-in only */}
            <Route element={<ProtectedRoute />}>
              <Route path="/onboarding" element={<OnboardingPage />} />

              <Route element={<SignedInLayout />}>
                <Route index element={<HomePage />} />
                <Route path="/discover" element={<DiscoverPage />} />
                <Route path="/create" element={<CreatePage />} />
                <Route path="/settings/insights" element={<CreatorInsightsPage />} />
                <Route path="/settings/close-friends" element={<CloseFriendsPage />} />
                <Route path="/settings/restricted" element={<RestrictedPage />} />
                <Route path="/messages/:chatId/disappearing" element={<ChatDisappearingPage />} />
                <Route path="/messages/:chatId/media" element={<ChatMediaPage />} />
                <Route path="/settings/login-activity" element={<LoginActivityPage />} />
                <Route path="/deals" element={<DealsHubPage />} />
                <Route path="/deals/:id" element={<DealRoomPage />} />
                <Route path="/stories/new" element={<StoryCreatePage />} />
                <Route path="/stories/:userId" element={<StoryViewerPage />} />
                <Route path="/p/:postId" element={<PostDetailPage />} />
                <Route path="/saved" element={<SavedPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/friends" element={<FriendsPage />} />
                <Route path="/friend-requests" element={<FriendRequestsPage />} />
                <Route path="/follow-requests" element={<FriendRequestsPage />} />

                <Route path="/u/:username" element={<ProfilePage />} />
                <Route path="/u/:username/followers" element={<FollowListPage />} />
                <Route path="/u/:username/following" element={<FollowListPage />} />
                <Route path="/u/:username/friends" element={<FollowListPage />} />

                <Route path="/messages" element={<InboxPage />} />
                <Route path="/message-settings" element={<MessageSettingsPage />} />
                <Route path="/message-settings/privacy" element={<MessagePrivacyPage />} />
                <Route path="/message-settings/themes" element={<ChatLookPage mode="theme" />} />
                <Route path="/message-settings/wallpaper" element={<ChatLookPage mode="wallpaper" />} />
                <Route path="/message-settings/archived" element={<ArchivedChatsPage />} />
                <Route path="/messages/:chatId" element={<ChatPage />} />

                <Route path="/reels" element={<ReelsPage />} />
                <Route path="/reels/new" element={<ReelCreatePage />} />
                <Route path="/reels/:id" element={<ReelPlayerPage />} />
                <Route path="/communities" element={<CommunitiesPage />} />
                <Route path="/communities/new" element={<CommunityFormPage mode="create" />} />
                <Route path="/c/:slug" element={<CommunityDetailPage />} />
                <Route path="/c/:slug/edit" element={<CommunityFormPage mode="edit" />} />

                <Route path="/call/:callId" element={<CallPage />} />
                <Route path="/report/:targetType/:targetId" element={<ReportPage />} />

                <Route path="/menu" element={<MenuPage />} />
                <Route path="/ai" element={<AiChatPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="/services" element={<AllInOnePage />} />
                <Route path="/pages" element={<PagesHomePage />} />
                <Route path="/pages/new" element={<PageFormPage mode="create" />} />
                <Route path="/page/:slug" element={<PageViewPage />} />
                <Route path="/page/:slug/chat" element={<PageChatPage />} />
                <Route path="/page/:slug/inbox" element={<PageInboxPage />} />
                <Route path="/page/:slug/inbox/:threadId" element={<PageChatPage />} />
                <Route path="/page/:slug/settings" element={<PageSettingsPage />} />
                <Route path="/page/:slug/policy" element={<PagePolicyPage />} />
                <Route path="/page/:slug/notifications" element={<PageNotificationsPage />} />
                <Route path="/page/:slug/edit" element={<PageFormPage mode="edit" />} />
                <Route path="/settings/notification-prefs" element={<NotificationPrefsPage />} />
                <Route path="/settings/your-data" element={<YourDataPage />} />
                <Route path="/settings/deactivate" element={<DeactivatePage />} />
                <Route path="/settings/media" element={<MyMediaPage />} />
                <Route path="/settings/copy-text" element={<CopyTextPage />} />
                <Route path="/settings/activity" element={<ActivityLogPage />} />
                <Route path="/settings/hidden-words" element={<HiddenWordsPage />} />
                <Route path="/settings/wellbeing" element={<WellbeingPage />} />
                <Route path="/settings/hidden-posts" element={<HiddenPostsPage />} />
                <Route path="/settings/snoozed" element={<SnoozedPage />} />
                <Route path="/settings/search-history" element={<SearchHistoryPage />} />
                <Route path="/settings/favorites" element={<FavoritesPage />} />
                <Route path="/settings/profile-style" element={<ProfileCustomizationPage />} />
                <Route path="/settings/display" element={<DisplayPrefsPage />} />
                <Route path="/settings/help" element={<HelpCenterPage />} />
                <Route path="/settings/about" element={<AboutPage />} />
                <Route path="/settings/support/status" element={<SupportStatusPage />} />
                <Route path="/settings/support/problem" element={<FeedbackPage kind="problem" />} />
                <Route path="/settings/support/bug" element={<FeedbackPage kind="bug" />} />
                <Route path="/settings/support/feature" element={<FeedbackPage kind="feature" />} />
                <Route path="/settings/support/contact" element={<FeedbackPage kind="support" />} />
                <Route path="/market" element={<MarketHomePage />} />
                <Route path="/market/sell" element={<MarketSellPage />} />
                <Route path="/market/mine" element={<MarketMinePage />} />
                <Route path="/market/:id" element={<MarketListingPage />} />
                <Route path="/settings" element={<SettingsHomePage />} />
                <Route path="/settings/section/:slug" element={<SettingsSectionPage />} />
                <Route path="/settings/profile" element={<EditProfilePage />} />
                <Route path="/settings/privacy" element={<PrivacyPage />} />
                <Route path="/settings/two-factor" element={<TwoFactorPage />} />
                <Route path="/settings/devices" element={<TrustedDevicesPage />} />
                <Route path="/settings/security-alerts" element={<SecurityAlertsPage />} />
                <Route path="/settings/change-email" element={<ChangeEmailPage />} />
                <Route path="/settings/change-password" element={<ChangePasswordPage />} />
                <Route path="/settings/blocked" element={<BlockedPage />} />
                <Route path="/settings/account" element={<AccountPage />} />

                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </AuthProvider>
    </ConfigGate>
  )
}
