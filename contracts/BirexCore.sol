// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./BTToken.sol";

interface IPriceFeed {
    function latestAnswer() external view returns (int256);
    function decimals() external view returns (uint8);
}

contract BirexCore is Ownable, ReentrancyGuard {
    BTToken public btToken;

    struct Position {
        address trader;
        address asset;       // price feed address
        uint256 collateral;  // in ETH (wei)
        uint256 size;        // notional size in USD (8 decimals)
        bool isLong;
        uint256 entryPrice;  // 8 decimals
        bool isOpen;
    }

    uint256 public nextPositionId;
    mapping(uint256 => Position) public positions;
    mapping(address => bool) public supportedAssets;

    uint256 public constant LEVERAGE_MAX = 10;
    uint256 public constant FEE_BPS = 10; // 0.1%

    event PositionOpened(uint256 indexed id, address indexed trader, address asset, uint256 size, bool isLong, uint256 price);
    event PositionClosed(uint256 indexed id, address indexed trader, int256 pnl);
    event AssetAdded(address indexed feed);

    constructor(address _btToken) Ownable(msg.sender) {
        btToken = BTToken(_btToken);
    }

    function addAsset(address priceFeed) external onlyOwner {
        supportedAssets[priceFeed] = true;
        emit AssetAdded(priceFeed);
    }

    function getPrice(address priceFeed) public view returns (uint256) {
        int256 price = IPriceFeed(priceFeed).latestAnswer();
        require(price > 0, "invalid price");
        return uint256(price);
    }

    function openPosition(address asset, bool isLong) external payable nonReentrant {
        require(supportedAssets[asset], "unsupported asset");
        require(msg.value > 0, "no collateral");

        uint256 price = getPrice(asset);
        // size = collateral * max leverage (simplified)
        uint256 size = (msg.value * price * LEVERAGE_MAX) / 1e18;

        uint256 fee = (size * FEE_BPS) / 10000;
        // mint BT tokens as fee rebate
        btToken.mint(msg.sender, fee);

        uint256 id = nextPositionId++;
        positions[id] = Position({
            trader: msg.sender,
            asset: asset,
            collateral: msg.value,
            size: size,
            isLong: isLong,
            entryPrice: price,
            isOpen: true
        });

        emit PositionOpened(id, msg.sender, asset, size, isLong, price);
    }

    function closePosition(uint256 positionId) external nonReentrant {
        Position storage pos = positions[positionId];
        require(pos.trader == msg.sender, "not your position");
        require(pos.isOpen, "already closed");

        uint256 exitPrice = getPrice(pos.asset);
        int256 pnl = _calculatePnl(pos, exitPrice);

        pos.isOpen = false;

        uint256 payout = pos.collateral;
        if (pnl > 0) {
            payout += uint256(pnl);
        } else if (pnl < 0 && uint256(-pnl) < pos.collateral) {
            payout -= uint256(-pnl);
        } else {
            payout = 0;
        }

        if (payout > 0 && address(this).balance >= payout) {
            payable(msg.sender).transfer(payout);
        }

        emit PositionClosed(positionId, msg.sender, pnl);
    }

    function _calculatePnl(Position memory pos, uint256 exitPrice) internal pure returns (int256) {
        int256 entry = int256(pos.entryPrice);
        int256 exit_ = int256(exitPrice);
        int256 size = int256(pos.size);

        int256 delta = pos.isLong ? (exit_ - entry) : (entry - exit_);
        return (delta * size) / entry;
    }

    receive() external payable {}
}

