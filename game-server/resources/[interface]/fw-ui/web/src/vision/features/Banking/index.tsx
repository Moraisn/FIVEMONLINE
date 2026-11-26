import "./style/index.scss";

import React, { useState } from "react";
import { fetchNui, useNuiEvent } from "@/hook";
import { NavBarComponent, StatistiquesComponent, TransactionsComponent, MyAccountComponent, TransferComponent } from "./components/";
import { useEscapeKey } from "@hooks/useKeys";

const Banking: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [navBar, setNavBar] = useState({ visible: false, current: "player", type: "player", name: "", accounts: [], isBoss: false, mugshot: "" });
  const [myAccount, setMyAccount] = useState({ visible: false, type: 'account' as 'account' | 'deposit' | 'withdraw', limit: 20, society: false, bank: 0, card: { number: "", date: "", name: "" }, maxAmount: "2000", isPremium: false, isPremiumPlus: false });
  const [transactions, setTransactions] = useState({visible: false, history: []});
  const [transfer, setTransfer] = useState({ visible: false });
  const [statistiques, setStatistiques] = useState({ visible: false, history: [] });

  useNuiEvent('nui:banking:visible', (status: any) => {
    setVisible(status.visible)
    setNavBar({ visible: status.navBar.visible, current: status.navBar.current, type: status.navBar.type, name: status.navBar.name, accounts: status.navBar.accounts, isBoss: status.navBar.isBoss, mugshot: status.navBar.mugshot });
    setMyAccount({ visible: status.myAccount.visible, type: status.myAccount.type, society: status.myAccount.society, bank: status.myAccount.bank, limit: status.myAccount.limit, card: status.myAccount.card, maxAmount: status.myAccount.maxAmount, isPremium: status.myAccount.isPremium, isPremiumPlus: status.myAccount.isPremiumPlus });
    setTransactions({ visible: status.transactions.visible, history: status.transactions.history });
    setTransfer({ visible: status.transfer.visible });
    setStatistiques({ visible: status.statistiques.visible, history: status.statistiques.history });
  });
  
  useEscapeKey(() => {
    fetchNui("nui:banking:close");
  }, visible);

  return visible ? (
    <div className="banking">
        <NavBarComponent data={{ visible: navBar.visible, type: navBar.type, name: navBar.name, current: navBar.current, accounts: navBar.accounts, isBoss: navBar.isBoss, mugshot: navBar.mugshot }}/>
        <StatistiquesComponent data={{ visible: statistiques.visible, history: statistiques.history }}/>
        <TransactionsComponent data={{ visible: transactions.visible, history: transactions.history }}/>
        <MyAccountComponent data={{ visible: myAccount.visible, type: myAccount.type, society: myAccount.society, bank: myAccount.bank, limit:myAccount.limit, card: myAccount.card, maxAmount: myAccount.maxAmount, isPremium: myAccount.isPremium, isPremiumPlus: myAccount.isPremiumPlus}}/>
        <TransferComponent data={{ visible: transfer.visible }}/>
    </div>
  ) : null;
};

export default Banking;