import { Routes } from '@angular/router';
import { devToolsEntryGuard } from './Guards/devtools-entry.guard';
import { LandingPageComponent } from './pages/landing-page/landing-page.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { HomeComponent } from './pages/home/home.component';
import { SpinnerComponent } from './components/spinner/spinner.component';
import { AccountComponent } from './pages/account/account.component';
import { LoginComponent } from './pages/login/login.component';
import { dashBoardGuard } from './Guards/dash-board.guard';
import { authGuardGuard } from './Guards/auth-guard.guard';
import { WalletComponent } from './pages/wallet/wallet.component';
import { ForgotPasswordComponent } from './pages/forgot-password/forgot-password.component';
import { NewPasswordComponent } from './pages/new-password/new-password.component';
import { RedeemComponent } from './pages/redeem/redeem.component';
import { SignupComponent } from './pages/signup/signup.component';
import { CredentialsComponent } from './components/credentials/credentials.component';
import { ChangePasswordComponent } from './pages/change-password/change-password/change-password.component';
import { TermsAndConditionsComponent } from './pages/landing-page/terms-and-conditions/terms-and-conditions.component';
import { Guidelines } from './pages/GuideLines/Guidelines.component';
import { EditUserprofileComponent } from './pages/edit-userprofile/edit-userprofile.component';
import { ProfileComponent } from './pages/profile/profile.component';
import { VerificationEmailComponent } from './pages/verification-email/verification-email.component';
import { ForgotChangePasswordComponent } from './forgot-change-password/forgot-change-password.component';
import { WildCardRedirectComponent } from './wild-card-redirect/wild-card-redirect.component';
import { VerifyPaymentComponent } from './pages/verify-payment/verify-payment.component';
// import { LotteryTicketsComponent } from './pages/lottery-tickets/lottery-tickets.component';
// import { LotteryMainComponent } from './pages/lottery/lottery-main/lottery-main.component';
import { RefundComponent } from './pages/refund/refund.component';
import { LotteryListComponent } from './pages/Lottery-Module/lottery-list/lottery-list.component';
import { LotteryHistoryComponent } from './pages/Lottery-Module/lottery-history/lottery-history.component';
import { LotteryNumbersComponent } from './pages/Lottery-Module/lottery-numbers/lottery-numbers.component';
import { SectrechCardListComponent } from './dashboard/Sectrech Cards/sectrech-card-list/sectrech-card-list.component';
import { BuyNowComponent } from './dashboard/Sectrech Cards/buy-now/buy-now.component';
import { SpinnerNewDesignComponent } from './components/spinner-new-design/spinner-new-design.component';
import { SpinnerNewComponent } from './components/spinner-new/spinner-new.component';
import { kycformComponent } from './pages/landing-page/kyc-form/kyc-form.component';
import { VerifypaymentstripeComponent } from './pages/verifypaymentstripe/verifypaymentstripe.component';
import { ViewReferalComponent } from './pages/view-referal/view-referal.component';
import { VerifyPaymentTaptapComponent } from './pages/verify-payment-taptap/verify-payment-taptap.component';
import { PrivacyPolicyComponent } from './pages/landing-page/privacy-policy/privacy-policy.component';
import { QuickGamesComponent } from './pages/quick-games/quick-games.component';
import { PlayerlevelComponent } from './pages/playerlevel/playerlevel.component';
import { AccountNewPasswordComponent } from './pages/account-new-password/account-new-password.component';
import { UnsubmailComponent } from './pages/unsubmail/unsubmail.component';
export const routes: Routes = [
  // {
  //   path: '',
  //   component: LandingPageComponent,
  //   canActivate: [authGuardGuard],
  // },
  {
    path: '',
    pathMatch: 'full',
    component: LandingPageComponent,
    canActivate: [authGuardGuard],
  },
  {
    path: 'ForgotPassword',
    component: ForgotPasswordComponent,
  },
  {
    path: 'reset-pass',
    component: ForgotChangePasswordComponent,
  },
  {
    path: 'new',
    component: NewPasswordComponent,
  },
  {
    path: 'SignUp',
    component: SignupComponent,
  },
  {
    path: 'VerifyEmail',
    component: VerificationEmailComponent,
  },
  {
    path: 'Help',
    component: TermsAndConditionsComponent,
  },
  {
    path: 'check',
    component: VerifyPaymentComponent,
  },
  {
    path: 'checkpay',
    component: VerifypaymentstripeComponent,
  },
  {
    path: 'checkstatus',
    component: VerifyPaymentTaptapComponent,
  },
  { path: 'Terms&Condition', component: TermsAndConditionsComponent },
  { path: 'Terms&Conditions', component: TermsAndConditionsComponent },
  { path: 'PrivacyPolicy', component: PrivacyPolicyComponent },

  // { path: 'Refund&Cancellation', component: RefundComponent },

  {
    path: 'dashboard',
    component: DashboardComponent,
    canActivate: [dashBoardGuard, authGuardGuard],
    children: [
      { path: 'home', component: HomeComponent },
      { path: 'spinner', component: SpinnerComponent },
      { path: 'player-lvl', component: PlayerlevelComponent },
      // { path: 'spinner', component: SpinnerNewComponent },
      // { path: 'spinner', component: SpinnerNewDesignComponent },
      { path: 'account', component: AccountComponent },
      { path: 'wallet', component: WalletComponent },
      { path: 'redeem', component: RedeemComponent },
      { path: 'credentials', component: CredentialsComponent },
      { path: 'changePass', component: ChangePasswordComponent },
      {
        path: 'complaints',
        loadComponent: () => import('./pages/complaints/complaints.component').then((m) => m.ComplaintsComponent),
      },
      {
        path: 'complaints/:id',
        loadComponent: () =>
          import('./pages/complaints/complaint-detail/complaint-detail.component').then((m) => m.ComplaintDetailComponent),
      },
      {
        path: 'write-review',
        loadComponent: () => import('./pages/write-review/write-review.component').then((m) => m.WriteReviewComponent),
      },
        {
    path: 'ForgotPassword',
    component: ForgotPasswordComponent,
  },
      { path: 'Terms&Conditions', component: TermsAndConditionsComponent },
      { path: 'PrivacyPolicy', component: PrivacyPolicyComponent },
      { path: 'GuideLines', component: Guidelines },
      { path: 'edit-profile', component: EditUserprofileComponent },
      { path: 'profile', component: ProfileComponent },
      { path: 'help-support', component: TermsAndConditionsComponent },
      { path: 'lottery', component: LotteryListComponent },
      { path: 'lottery-number', component: LotteryNumbersComponent },
      { path: 'SectrechCards', component: SectrechCardListComponent },
      { path: 'quick-games', component: QuickGamesComponent },
      { path: 'KYCform', component: kycformComponent },
      { path: 'referallist', component: ViewReferalComponent },

      // Old game URLs (before the games were renamed/canonicalized) - kept so bookmarks and shared links still open the game.
      { path: 'royalmatch', redirectTo: 'ace-win', pathMatch: 'full' },
      { path: 'BottleShooter', redirectTo: 'lucky-trigger', pathMatch: 'full' },
      { path: 'DiceRoll', redirectTo: 'sum-dice', pathMatch: 'full' },
      { path: 'bufalo-slot', redirectTo: 'cashbull', pathMatch: 'full' },
      // CZ's scratch-card game keeps its existing route name/component (SectrechCards); 'scratch' is
      // only an alias so the shared game-account.config.ts route ('scratch') resolves to it too.
      { path: 'scratch', redirectTo: 'SectrechCards', pathMatch: 'full' },
      { path: 'TreasurePick', redirectTo: 'treasure-pick', pathMatch: 'full' },
      { path: 'stackbuilder', redirectTo: 'stack-builder', pathMatch: 'full' },
      { path: 'StackBuilder', redirectTo: 'stack-builder', pathMatch: 'full' },
      { path: 'Avaitar', redirectTo: 'aviator', pathMatch: 'full' },
      { path: 'Baccaret', redirectTo: 'baccarat', pathMatch: 'full' },
      { path: 'slot777', redirectTo: 'slot-777', pathMatch: 'full' },
      { path: 'joker777', redirectTo: 'joker-777', pathMatch: 'full' },
      { path: 'Roulette', redirectTo: 'roulette', pathMatch: 'full' },
      { path: 'Mines', redirectTo: 'mines', pathMatch: 'full' },
      { path: 'Plinko', redirectTo: 'plinko', pathMatch: 'full' },
      { path: 'Keno', redirectTo: 'keno', pathMatch: 'full' },
      { path: 'Double', redirectTo: 'double', pathMatch: 'full' },
      { path: 'Coin', redirectTo: 'toss', pathMatch: 'full' },
      { path: 'Slots', redirectTo: 'slots', pathMatch: 'full' },

      { path: 'treasure-pick', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/TreasurePick/treasurepick.component').then(m => m.TreasurepickComponent) },
      { path: 'stack-builder', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/stackbuilder/stackbuilder.component').then(m => m.AppComponent) },
      { path: 'ace-win', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/royalmatch/royalmatch.component').then(m => m.AppComponent) },
      { path: 'card-brag-3', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/card-brag-3/card-brag-3.component').then(m => m.AppComponent) },
      { path: 'game-account/:gameCode', canActivate: [devToolsEntryGuard], loadComponent: () => import('./games/shared/game-account/game-account.component').then(m => m.GameAccountComponent) },
      { path: 'aviator', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/Avaitar/avaitar/avaitar.component').then(m => m.AvaitarComponent) },
      { path: 'lucky-trigger', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/bottle-shooter/bottle-shooter.component').then(m => m.AppComponent) },
      { path: 'baccarat', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/Baccaret/game-table/game-table.component').then(m => m.GameTableComponent) },
      { path: 'sum-dice', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/dice-roll/dice-roll.component').then(m => m.App) },
      { path: 'space-hunt', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/space-hunt/space-hunt.component').then(m => m.SpaceHuntComponent) },
      { path: 'cashbull', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/bufalo-slot/bufalo-slot.component').then(m => m.AppComponent) },
      { path: 'slot-777', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/slot777/slot777.component').then(m => m.AppComponent) },
      { path: 'joker-777', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/joker777/joker777.component').then(m => m.AppComponent) },
      { path: 'roulette', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/Roullet/game-layout/game-layout.component').then(m => m.GameLayoutComponent) },
      { path: 'mines', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/Mines/mines.component').then(m => m.MinesComponent) },
      { path: 'plinko', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/Plinko/plinko.component').then(m => m.PlinkoComponent) },
      { path: 'keno', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/keno/keno.component').then(m => m.KenoComponent) },
      { path: 'double', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/double/double.component').then(m => m.DoubleComponent) },
      { path: 'toss', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/coin-flip/coin-flip.component').then(m => m.CoinFlipComponent) },
      { path: 'slots', canActivate: [devToolsEntryGuard], loadComponent: () => import('../app/games/component/slots/slots.component').then(m => m.SlotsComponent) },
      {
        path: 'dark-castle',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/darkCastle/darkCastle').then(
            (m) => m.DarkCastleComponent,
          ),
      },
      {
        path: 'diamonds-and-mines',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/diamonds-and-mines/diamonds-and-mines').then(
            (m) => m.DiamondsAndMinesComponent,
          ),
      },
      {
        path: 'european-roulette',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/european-roulette/european-roulette').then(
            (m) => m.EuropeanRouletteComponent,
          ),
      },
      {
        path: 'lucky-duck',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/lucky-duck/lucky-duck.component').then(
            (m) => m.AppComponent,
          ),
      },
      {
        path: 'luxury-slots',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/luxury-slots/luxury-slots.component').then(
            (m) => m.AppComponent,
          ),
      },
      {
        path: 'hexa-keno',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/hexakeno/hexakeno').then(
            (m) => m.HexakenoComponent,
          ),
      },
      {
        path: 'prism-dash',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/prismdash/prismdash').then(
            (m) => m.PrismdashComponent,
          ),
      },
      {
        path: 'rocket-dice',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/rocket-dice/rocket-dice').then(
            (m) => m.RocketDiceComponent,
          ),
      },
      {
        path: 'shining-diamond',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/shining-diamond/shining-diamond').then(
            (m) => m.ShiningDiamondComponent,
          ),
      },
      {
        path: 'luxury-feast',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/luxuryfeast/luxuryfeast').then(
            (m) => m.LuxuryfeastComponent,
          ),
      },
      {
        path: 'sugar-plinko',
        canActivate: [devToolsEntryGuard],
        loadComponent: () =>
          import('../app/games/component/sugarplinko/sugarplinko').then(
            (m) => m.SugarplinkoComponent,
          ),
      },
      {
        path: 'buy-now/:cardData',
        loadComponent: () =>
          import('./dashboard/Sectrech Cards/buy-now/buy-now.component').then(
            (m) => m.BuyNowComponent
          ),
        data: { renderMode: 'client' }, // disables prerendering for this route
      },

      {
        path: 'lottery-history',
        loadComponent: () =>
          import(
            './pages/Lottery-Module/lottery-history/lottery-history.component'
          ).then((m) => m.LotteryHistoryComponent),
      },
      {
        path: 'promo-wheel',
        loadComponent: () =>
          import('./pages/promo-wheel-page/promo-wheel-page.component').then(
            (m) => m.PromoWheelPageComponent,
          ),
      },
    ],
  },
  {
    path: 'login',
    component: LoginComponent,
  },
  {
    path: 'account-new-password',
    component: AccountNewPasswordComponent,
  },
  {
    path: 'checkunsub',
    component: UnsubmailComponent,
  },

  {
    path: '**',
    component: WildCardRedirectComponent,
  },
];
