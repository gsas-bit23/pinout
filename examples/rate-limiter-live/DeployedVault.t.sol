// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {RateLimitedVault} from "../rate-limiter/RateLimitedVault.sol";
import {RateLimiter1023Pinout as Limiter} from "./RateLimiter1023Pinout.sol";

interface ICircuits {
    function netlist(uint256 id) external view returns (bytes memory);
    function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);
}

/// Uses the vault and circuit that are really on X Layer mainnet. Deposits and withdrawals happen
/// only on the local fork.
contract DeployedVaultTest is Test {
    RateLimitedVault constant VAULT = RateLimitedVault(0xF6E38Ad3f6960090F81ec0DA9873B90FA71Be4c7);
    address alice = makeAddr("alice");

    modifier onlyFork() {
        vm.skip(address(VAULT).code.length == 0);
        _;
    }

    function test_vaultUsesCircuit1023() public onlyFork {
        assertEq(VAULT.processor(), Limiter.PROCESSOR);
        assertEq(VAULT.circuitId(), Limiter.CIRCUIT_ID);
        assertEq(VAULT.circuitId(), 1023);
        assertEq(VAULT.window(), 1 hours);
    }

    function test_circuitOnChainIsTheOneInThisRepo() public onlyFork {
        ICircuits circuits = ICircuits(Limiter.PROCESSOR);
        (uint32 nIn, uint32 nOut, uint32 nState, uint32 gates) = circuits.circuitInfo(1023);
        assertEq(nIn, 2);
        assertEq(nOut, 3);
        assertEq(nState, 2);
        assertEq(gates, 26);
        bytes memory local = vm.parseJsonBytes(vm.readFile("examples/rate-limiter/netlist.json"), ".netlist");
        assertEq(circuits.netlist(1023), local);
    }

    function test_deployedVaultRefusesFourthWithdrawal() public onlyFork {
        vm.deal(alice, 1 ether);
        vm.startPrank(alice);
        VAULT.deposit{value: 1 ether}();
        for (uint8 left = 3; left > 0; --left) {
            assertEq(VAULT.remaining(alice), left);
            VAULT.withdraw(0.1 ether);
        }

        uint256 retryAt = block.timestamp + 1 hours;
        vm.expectRevert(abi.encodeWithSelector(RateLimitedVault.RateLimited.selector, retryAt));
        VAULT.withdraw(0.1 ether);

        vm.warp(retryAt);
        VAULT.withdraw(0.1 ether);
        assertEq(VAULT.remaining(alice), 2);
        assertEq(alice.balance, 0.4 ether);
    }
}
