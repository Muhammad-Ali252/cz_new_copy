import { Routes } from '@angular/router';
import { devToolsEntryGuard } from './Guards/devtools-entry.guard';
import { LandingPageComponent } from './pages/landing-page/landing-page.component';
import { dashBoardGuard } from './Guards/dash-board.guard';
import { authGuardGuard } from './Guards/auth-guard.guard';
// import { LotteryTicketsComponent } from './pages/lottery-tickets/lottery-tickets.component';
// import { LotteryMainComponent } from './pages/lottery/lottery-main/lottery-main.component';
import { RefundComponent } from './pages/refund/refund.component';
import { LotteryHistoryComponent } from './pages/Lottery-Module/lottery-history/lottery-history.component';
import { BuyNowComponent } from './dashboard/Sectrech Cards/buy-now/buy-now.component';
import { SpinnerNewDesignComponent } from './components/spinner-new-design/spinner-new-design.component';
import { SpinnerNewComponent } from './components/spinner-new/spinner-new.component';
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
    loadComponent: () => import('./pages/forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent),
  },
  {
    path: 'reset-pass',
    loadComponent: () => import('./forgot-change-password/forgot-change-password.component').then((m) => m.ForgotChangePasswordComponent),
  },
  {
    path: 'new',
    loadComponent: () => import('./pages/new-password/new-password.component').then((m) => m.NewPasswordComponent),
  },
  {
    path: 'SignUp',
    loadComponent: () => import('./pages/signup/signup.component').then((m) => m.SignupComponent),
  },
  {
    path: 'VerifyEmail',
    loadComponent: () => import('./pages/verification-email/verification-email.component').then((m) => m.VerificationEmailComponent),
  },
  {
    path: 'Help',
    loadComponent: () => import('./pages/landing-page/terms-and-conditions/terms-and-conditions.component').then((m) => m.TermsAndConditionsComponent),
  },
  {
    path: 'check',
    loadComponent: () => import('./pages/verify-payment/verify-payment.component').then((m) => m.VerifyPaymentComponent),
  },
  {
    path: 'checkpay',
    loadComponent: () => import('./pages/verifypaymentstripe/verifypaymentstripe.component').then((m) => m.VerifypaymentstripeComponent),
  },
  {
    path: 'checkstatus',
    loadComponent: () => import('./pages/verify-payment-taptap/verify-payment-taptap.component').then((m) => m.VerifyPaymentTaptapComponent),
  },
  { path: 'Terms&Condition', loadComponent: () => import('./pages/landing-page/terms-and-conditions/terms-and-conditions.component').then((m) => m.TermsAndConditionsComponent) },
  { path: 'Terms&Conditions', loadComponent: () => import('./pages/landing-page/terms-and-conditions/terms-and-conditions.component').then((m) => m.TermsAndConditionsComponent) },
  { path: 'PrivacyPolicy', loadComponent: () => import('./pages/landing-page/privacy-policy/privacy-policy.component').then((m) => m.PrivacyPolicyComponent) },

  // { path: 'Refund&Cancellation', component: RefundComponent },

  {
    path: 'dashboard',
    loadComponent: () => import('./dashboard/dashboard.component').then((m) => m.DashboardComponent),
    canActivate: [dashBoardGuard, authGuardGuard],
    children: [
      { path: 'home', loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent) },
      { path: 'spinner', loadComponent: () => import('./components/spinner/spinner.component').then((m) => m.SpinnerComponent) },
      { path: 'player-lvl', loadComponent: () => import('./pages/playerlevel/playerlevel.component').then((m) => m.PlayerlevelComponent) },
      // { path: 'spinner', component: SpinnerNewComponent },
      // { path: 'spinner', component: SpinnerNewDesignComponent },
      { path: 'account', loadComponent: () => import('./pages/account/account.component').then((m) => m.AccountComponent) },
      { path: 'wallet', loadComponent: () => import('./pages/wallet/wallet.component').then((m) => m.WalletComponent) },
      { path: 'redeem', loadComponent: () => import('./pages/redeem/redeem.component').then((m) => m.RedeemComponent) },
      { path: 'credentials', loadComponent: () => import('./components/credentials/credentials.component').then((m) => m.CredentialsComponent) },
      { path: 'changePass', loadComponent: () => import('./pages/change-password/change-password/change-password.component').then((m) => m.ChangePasswordComponent) },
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
    loadComponent: () => import('./pages/forgot-password/forgot-password.component').then((m) => m.ForgotPasswordComponent),
  },
      { path: 'Terms&Conditions', loadComponent: () => import('./pages/landing-page/terms-and-conditions/terms-and-conditions.component').then((m) => m.TermsAndConditionsComponent) },
      { path: 'PrivacyPolicy', loadComponent: () => import('./pages/landing-page/privacy-policy/privacy-policy.component').then((m) => m.PrivacyPolicyComponent) },
      { path: 'GuideLines', loadComponent: () => import('./pages/GuideLines/Guidelines.component').then((m) => m.Guidelines) },
      { path: 'edit-profile', loadComponent: () => import('./pages/edit-userprofile/edit-userprofile.component').then((m) => m.EditUserprofileComponent) },
      { path: 'profile', loadComponent: () => import('./pages/profile/profile.component').then((m) => m.ProfileComponent) },
      { path: 'help-support', loadComponent: () => import('./pages/landing-page/terms-and-conditions/terms-and-conditions.component').then((m) => m.TermsAndConditionsComponent) },
      { path: 'lottery', loadComponent: () => import('./pages/Lottery-Module/lottery-list/lottery-list.component').then((m) => m.LotteryListComponent) },
      { path: 'lottery-number', loadComponent: () => import('./pages/Lottery-Module/lottery-numbers/lottery-numbers.component').then((m) => m.LotteryNumbersComponent) },
      { path: 'SectrechCards', loadComponent: () => import('./dashboard/Sectrech Cards/sectrech-card-list/sectrech-card-list.component').then((m) => m.SectrechCardListComponent) },
      { path: 'quick-games', loadComponent: () => import('./pages/quick-games/quick-games.component').then((m) => m.QuickGamesComponent) },
      { path: 'KYCform', loadComponent: () => import('./pages/landing-page/kyc-form/kyc-form.component').then((m) => m.kycformComponent) },
      { path: 'referallist', loadComponent: () => import('./pages/view-referal/view-referal.component').then((m) => m.ViewReferalComponent) },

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
    loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'account-new-password',
    loadComponent: () => import('./pages/account-new-password/account-new-password.component').then((m) => m.AccountNewPasswordComponent),
  },
  {
    path: 'checkunsub',
    loadComponent: () => import('./pages/unsubmail/unsubmail.component').then((m) => m.UnsubmailComponent),
  },

  {
    path: '**',
    loadComponent: () => import('./wild-card-redirect/wild-card-redirect.component').then((m) => m.WildCardRedirectComponent),
  },
];
